import accountEmails from "emails/account.js";
import database from "infra/database.js";
import { ForbiddenError, UnauthorizedError, ValidationError } from "infra/errors.js";
import { getClientIp } from "infra/validation.js";
import { safeNextOrNull } from "lib/safeNext.js";
import authentication from "models/authentication.js";
import authToken, { TYPES } from "models/authToken.js";
import oauth from "models/oauth.js";
import password from "models/password.js";
import rateLimit from "models/rateLimit.js";
import session from "models/session.js";
import user from "models/user.js";

// Fluxos da conta: cadastro, confirmação de e-mail, login (com reativação), perfil, senha, recuperação de senha e
// desativação. Dono: fase 2A. Regras: proposta.md (3.1 e 3.2) e "Regras da fase 2" do plano.
//
// Decisões de segurança:
// - Cadastro, reenvio de confirmação e recuperação de senha respondem igual exista ou não o e-mail. Quem já tem
//   conta recebe um e-mail avisando, em vez de ver "e-mail em uso" na tela.
// - Username é público (aparece nos grupos), então "username em uso" é informado direto.
// - Conta com e-mail nunca confirmado não prova dono: um novo cadastro com o mesmo e-mail substitui a anterior
//   (evita que alguém "reserve" o e-mail de outra pessoa com uma senha conhecida).
// - Login com e-mail não confirmado ou conta desativada só é diferenciado DEPOIS de a senha estar certa.

export const REACTIVATION_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const LIMITS = {
    signupIp: { limit: 10, windowSeconds: 60 * 60 },
    signupEmail: { limit: 5, windowSeconds: 60 * 60 },
    loginIp: { limit: 30, windowSeconds: 15 * 60 },
    loginAccount: { limit: 10, windowSeconds: 15 * 60 },
    emailVerificationIp: { limit: 10, windowSeconds: 60 * 60 },
    emailVerificationTarget: { limit: 5, windowSeconds: 60 * 60 },
    passwordResetIp: { limit: 10, windowSeconds: 60 * 60 },
    passwordResetEmail: { limit: 5, windowSeconds: 60 * 60 },
    passwordCheckUser: { limit: 10, windowSeconds: 15 * 60 },
    emailChangeUser: { limit: 5, windowSeconds: 60 * 60 },
};

// ---------- Erros específicos (formato público igual ao dos outros, com `name` próprio) ----------

export class EmailNotVerifiedError extends ForbiddenError {
    constructor() {
        super({
            message: "Confirme seu e-mail antes de entrar.",
            action: "Abra o link que enviamos para o seu e-mail. Se não encontrou, peça um novo.",
        });
        this.name = "EmailNotVerifiedError";
    }
}

export class AccountDeactivatedError extends ForbiddenError {
    constructor({ reactivationDeadline }) {
        super({
            message: "Esta conta está desativada.",
            action: "Reative a conta para voltar a usá-la e aos seus grupos.",
        });
        this.name = "AccountDeactivatedError";
        this.reactivationDeadline = reactivationDeadline;
    }

    toJSON() {
        return { ...super.toJSON(), reactivation_deadline: this.reactivationDeadline };
    }
}

function invalidCredentials() {
    return new UnauthorizedError({
        message: "E-mail, username ou senha incorretos.",
        action: "Confira os dados e tente novamente.",
    });
}

function reactivationDeadline(deletedAt) {
    return new Date(new Date(deletedAt).getTime() + REACTIVATION_WINDOW_DAYS * DAY_MS);
}

function isWithinReactivationWindow(userRow) {
    return Boolean(userRow.deleted_at) && !userRow.anonymized_at && reactivationDeadline(userRow.deleted_at) > new Date();
}

function lower(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

async function assertCurrentPassword(userRow, plainPassword) {
    await rateLimit.consume(`password-check:user:${userRow.id}`, LIMITS.passwordCheckUser);
    const matches = await password.compare(typeof plainPassword === "string" ? plainPassword : "", userRow.password_hash);
    if (!matches) {
        throw new ValidationError({ message: "Senha atual incorreta.", action: "Digite a senha que você usa para entrar." });
    }
}

// ---------- Cadastro e confirmação de e-mail ----------

// Cria a conta (e-mail ainda não confirmado) e envia o link de confirmação. Resposta igual exista ou não o e-mail.
async function signup({ username, email, name, password: plainPassword, next }, request) {
    await rateLimit.consume(`signup:ip:${getClientIp(request)}`, LIMITS.signupIp);

    const normalizedEmail = user.normalizeEmail(email);
    user.validateUsername(username);
    user.validateEmail(normalizedEmail);
    user.validateName(name);
    user.validatePassword(plainPassword);

    await rateLimit.consume(`signup:email:${normalizedEmail}`, LIMITS.signupEmail);

    // Calculado sempre, para o tempo de resposta não revelar se o e-mail já existe.
    const passwordHash = await password.hash(plainPassword);
    const existing = await user.findOneByEmail(normalizedEmail);
    const nextPath = safeNextOrNull(next);

    // Conta já confirmada (ativa ou desativada): avisa o dono por e-mail; a tela mostra a mesma mensagem de sucesso.
    if (existing && (existing.email_verified_at || existing.deleted_at)) {
        // O username é público: se estiver em uso por OUTRA conta, informamos (igual ao caminho normal).
        await user.assertUsernameAvailable(username, { exceptUserId: existing.id });
        await accountEmails.sendAccountAlreadyExists({ to: existing.email, name: existing.name, deactivated: Boolean(existing.deleted_at) });
        return { email: normalizedEmail };
    }

    await user.assertUsernameAvailable(username, { exceptUserId: existing?.id });

    const { created, verification } = await database
        .transaction(async (client) => {
            // Conta nunca confirmada com o mesmo e-mail: ninguém provou ser dono dela (não tem sessões, grupos nem
            // conteúdo, porque não dá para entrar sem confirmar). O cadastro novo a substitui.
            if (existing) {
                await client.query({
                    text: "DELETE FROM users WHERE id = $1 AND email_verified_at IS NULL AND deleted_at IS NULL;",
                    values: [existing.id],
                });
            }
            const createdUser = await user.insertWithHash({ username, email: normalizedEmail, name, passwordHash }, { executor: client });
            const createdToken = await authToken.create(createdUser.id, TYPES.VERIFY_EMAIL, { executor: client });
            return { created: createdUser, verification: createdToken };
        })
        .catch((error) => {
            // Corrida: outra requisição cadastrou o mesmo e-mail entre a busca e o INSERT. Mesma resposta de sucesso.
            if (error instanceof ValidationError && /e-mail/.test(error.message)) return { created: null, verification: null };
            throw error;
        });

    if (created) {
        await accountEmails.sendEmailVerification({ to: created.email, name: created.name, token: verification.token, next: nextPath });
    }

    return { email: normalizedEmail };
}

// Reenvia o link de confirmação. Aceita e-mail ou username (a tela de login só tem o que a pessoa digitou). Resposta
// sempre igual.
async function requestEmailVerification({ email, login, next }, request) {
    await rateLimit.consume(`email-verification:ip:${getClientIp(request)}`, LIMITS.emailVerificationIp);

    const target = lower(email || login);
    if (!target) {
        throw new ValidationError({ message: "Informe seu e-mail.", action: "Digite o e-mail usado no cadastro." });
    }
    await rateLimit.consume(`email-verification:target:${target}`, LIMITS.emailVerificationTarget);

    const found = await user.findOneByLogin(target);
    if (found && !found.email_verified_at && !found.deleted_at) {
        const verification = await authToken.create(found.id, TYPES.VERIFY_EMAIL);
        await accountEmails.sendEmailVerification({ to: found.email, name: found.name, token: verification.token, next: safeNextOrNull(next) });
    }
}

// Confirma o e-mail do cadastro (verify_email) ou o novo e-mail de uma troca (change_email).
async function confirmEmail(plainToken) {
    return database.transaction(async (client) => {
        const consumed = await authToken.consume(plainToken, [TYPES.VERIFY_EMAIL, TYPES.CHANGE_EMAIL], { executor: client });

        if (consumed.type === TYPES.VERIFY_EMAIL) {
            const result = await client.query({
                text: `
                    UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
                    WHERE id = $1 AND anonymized_at IS NULL
                    RETURNING email, email_verified_at;
                `,
                values: [consumed.user_id],
            });
            if (result.rowCount === 0) throw expiredLink();
            return { type: consumed.type, email: result.rows[0].email };
        }

        // Troca de e-mail: o novo endereço pode ter sido usado por outra conta depois do pedido.
        const taken = await client.query({
            text: "SELECT 1 FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL AND id <> $2 LIMIT 1;",
            values: [consumed.new_email, consumed.user_id],
        });
        if (taken.rowCount > 0) {
            throw new ValidationError({
                message: "Este e-mail passou a ser usado por outra conta.",
                action: "Peça a troca para outro endereço.",
            });
        }

        let result;
        try {
            result = await client.query({
                text: `
                    UPDATE users SET email = $2, email_verified_at = now(), updated_at = now()
                    WHERE id = $1 AND deleted_at IS NULL
                    RETURNING email;
                `,
                values: [consumed.user_id, consumed.new_email],
            });
        } catch (error) {
            if (database.isUniqueViolation(error, "users_email_unique")) {
                throw new ValidationError({ message: "Este e-mail já está em uso.", action: "Peça a troca para outro endereço." });
            }
            throw error;
        }
        if (result.rowCount === 0) throw expiredLink();

        // Links antigos (outras trocas pendentes, recuperação de senha enviada ao endereço antigo) deixam de valer.
        await authToken.invalidateAll(consumed.user_id, TYPES.CHANGE_EMAIL, { executor: client });
        await authToken.invalidateAll(consumed.user_id, TYPES.RESET_PASSWORD, { executor: client });

        return { type: consumed.type, email: result.rows[0].email };
    });
}

function expiredLink() {
    return new ValidationError({ message: "Este link não pode mais ser usado.", action: "Peça um novo link." });
}

// ---------- Login, logout e reativação ----------

// Confere as credenciais e cria a sessão. Conta desativada (até 30 dias): sem `reactivate`, responde
// AccountDeactivatedError (403) para a tela oferecer a reativação; com `reactivate: true`, reativa e entra.
async function login({ login: loginValue, password: plainPassword, reactivate = false }, request) {
    if (typeof loginValue !== "string" || !loginValue.trim() || typeof plainPassword !== "string" || !plainPassword) {
        throw new ValidationError({ message: "Informe seu e-mail ou username e a senha.", action: "Preencha os dois campos." });
    }

    const accountKey = `login:account:${lower(loginValue)}`;
    await rateLimit.consume(`login:ip:${getClientIp(request)}`, LIMITS.loginIp);
    await rateLimit.consume(accountKey, LIMITS.loginAccount);

    const candidate = await authentication.verifyCredentials(loginValue.trim(), plainPassword);

    if (candidate.deleted_at) {
        // Passou da janela de 30 dias (a rotina de anonimização ainda não rodou): a conta não existe mais.
        if (!isWithinReactivationWindow(candidate)) throw invalidCredentials();
        if (reactivate !== true) {
            throw new AccountDeactivatedError({ reactivationDeadline: reactivationDeadline(candidate.deleted_at) });
        }
        await reactivateAccount(candidate.id);
    }

    if (!candidate.email_verified_at) throw new EmailNotVerifiedError();

    await rateLimit.reset(accountKey);
    const created = await authentication.createSession(candidate.id, request);
    const current = await user.findOneById(candidate.id);
    return { session: created, user: current, reactivated: Boolean(candidate.deleted_at) };
}

// Volta a conta ao normal: participações não encerradas deixam de estar suspensas. Não volta a ficar atribuído
// às discussões (regra da fase 2).
async function reactivateAccount(userId) {
    await database.transaction(async (client) => {
        const result = await client.query({
            text: `
                UPDATE users SET deleted_at = NULL, updated_at = now()
                WHERE id = $1 AND deleted_at IS NOT NULL AND anonymized_at IS NULL
                  AND deleted_at > now() - make_interval(days => $2)
                RETURNING id;
            `,
            values: [userId, REACTIVATION_WINDOW_DAYS],
        });
        if (result.rowCount === 0) throw invalidCredentials();

        await client.query({
            text: `
                UPDATE memberships SET suspended_at = NULL, updated_at = now()
                WHERE user_id = $1 AND left_at IS NULL AND suspended_at IS NOT NULL;
            `,
            values: [userId],
        });
    });
}

async function logout(context) {
    await session.revoke(context.session.id, context.user.id);
}

// ---------- Perfil ----------

// Atualiza nome e username na hora. E-mail: pede a senha atual, envia confirmação para o novo endereço e só troca
// quando o link for aberto (o antigo recebe um aviso). Devolve `{ user, pendingEmail }`.
async function updateProfile(currentUser, body) {
    const changes = {};

    if (body.name !== undefined) {
        user.validateName(body.name);
        changes.name = body.name.trim();
    }

    if (body.username !== undefined && body.username !== currentUser.username) {
        user.validateUsername(body.username);
        await user.assertUsernameAvailable(body.username, { exceptUserId: currentUser.id });
        changes.username = body.username;
    }

    let pendingEmail = null;
    if (body.email !== undefined) {
        const newEmail = user.normalizeEmail(body.email);
        if (newEmail !== currentUser.email) {
            user.validateEmail(newEmail);
            await assertCurrentPassword(currentUser, body.password);
            await rateLimit.consume(`email-change:user:${currentUser.id}`, LIMITS.emailChangeUser);
            await user.assertEmailAvailable(newEmail, { exceptUserId: currentUser.id });
            pendingEmail = newEmail;
        }
    }

    let updated = currentUser;
    if (Object.keys(changes).length > 0) {
        try {
            const result = await database.query({
                text: `
                    UPDATE users
                       SET name = COALESCE($2, name), username = COALESCE($3, username), updated_at = now()
                     WHERE id = $1
                    RETURNING ${user.SELECT_COLUMNS};
                `,
                values: [currentUser.id, changes.name ?? null, changes.username ?? null],
            });
            updated = result.rows[0];
        } catch (error) {
            if (database.isUniqueViolation(error, "users_username_unique")) {
                throw new ValidationError({ message: "Este username já está em uso.", action: "Escolha outro username." });
            }
            throw error;
        }
    }

    if (pendingEmail) {
        await authToken.invalidateAll(currentUser.id, TYPES.CHANGE_EMAIL);
        const change = await authToken.create(currentUser.id, TYPES.CHANGE_EMAIL, { newEmail: pendingEmail });
        await accountEmails.sendEmailChangeConfirmation({ to: pendingEmail, name: updated.name, token: change.token });
        await accountEmails.sendEmailChangeNotice({ to: currentUser.email, name: updated.name, newEmail: pendingEmail });
    }

    return { user: updated, pendingEmail };
}

// ---------- Senha ----------

// Troca a senha estando logado: pede a atual e encerra as outras sessões (a atual continua).
async function changePassword(context, { current_password: currentPassword, new_password: newPassword }) {
    const currentUser = context.user;
    await assertCurrentPassword(currentUser, currentPassword);
    user.validatePassword(newPassword);

    const passwordHash = await password.hash(newPassword);
    await database.transaction(async (client) => {
        await client.query({
            text: "UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1;",
            values: [currentUser.id, passwordHash],
        });
        await client.query({
            text: "DELETE FROM sessions WHERE user_id = $1 AND id <> $2;",
            values: [currentUser.id, context.session.id],
        });
        await authToken.invalidateAll(currentUser.id, TYPES.RESET_PASSWORD, { executor: client });
        await oauth.revokeAllByUserIds([currentUser.id], { executor: client });
    });

    await accountEmails.sendPasswordChangedNotice({ to: currentUser.email, name: currentUser.name });
}

// Pede um link de recuperação. Resposta sempre igual. Vale para conta ativa ou desativada dentro da janela (quem
// esqueceu a senha também precisa conseguir reativar).
async function requestPasswordReset({ email }, request) {
    await rateLimit.consume(`password-reset:ip:${getClientIp(request)}`, LIMITS.passwordResetIp);

    const normalizedEmail = user.normalizeEmail(email);
    if (typeof normalizedEmail !== "string" || !normalizedEmail) {
        throw new ValidationError({ message: "Informe seu e-mail.", action: "Digite o e-mail da sua conta." });
    }
    user.validateEmail(normalizedEmail);
    await rateLimit.consume(`password-reset:email:${normalizedEmail}`, LIMITS.passwordResetEmail);

    const found = await user.findOneByEmail(normalizedEmail);
    if (!found) return;
    if (found.deleted_at && !isWithinReactivationWindow(found)) return;

    const reset = await authToken.create(found.id, TYPES.RESET_PASSWORD);
    await accountEmails.sendPasswordReset({ to: found.email, name: found.name, token: reset.token });
}

// Cria a nova senha pelo link: uso único, encerra todas as sessões e marca o e-mail como confirmado (o link provou
// que a pessoa recebe e-mails nesse endereço).
async function resetPassword(plainToken, { password: newPassword }) {
    user.validatePassword(newPassword);
    const passwordHash = await password.hash(newPassword);

    await database.transaction(async (client) => {
        const consumed = await authToken.consume(plainToken, [TYPES.RESET_PASSWORD], { executor: client });
        const result = await client.query({
            text: `
                UPDATE users
                   SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now()
                 WHERE id = $1 AND anonymized_at IS NULL
                RETURNING id;
            `,
            values: [consumed.user_id, passwordHash],
        });
        if (result.rowCount === 0) throw expiredLink();

        await authToken.invalidateAll(consumed.user_id, TYPES.RESET_PASSWORD, { executor: client });
        await client.query({ text: "DELETE FROM sessions WHERE user_id = $1;", values: [consumed.user_id] });
        await oauth.revokeAllByUserIds([consumed.user_id], { executor: client });
    });
}

// ---------- Desativação (exclusão) ----------

// Grupos (não excluídos) em que o usuário é o único Administrador ativo.
async function findGroupsWhereSoleAdmin(userId) {
    const result = await database.query({
        text: `
            SELECT g.id, g.name
              FROM memberships m
              JOIN groups g ON g.id = m.group_id
             WHERE m.user_id = $1
               AND m.role = 'admin'
               AND m.left_at IS NULL
               AND m.suspended_at IS NULL
               AND g.deleted_at IS NULL
               AND NOT EXISTS (
                   SELECT 1
                     FROM memberships other
                     JOIN users other_user ON other_user.id = other.user_id
                    WHERE other.group_id = g.id
                      AND other.user_id <> $1
                      AND other.role = 'admin'
                      AND other.left_at IS NULL
                      AND other.suspended_at IS NULL
                      AND other_user.deleted_at IS NULL
               )
             ORDER BY g.name;
        `,
        values: [userId],
    });
    return result.rows;
}

// Desativa a conta (soft delete). Pede a senha; bloqueia se for o único Administrador ativo de algum grupo.
// Suspende as participações, tira das atribuições e encerra todas as sessões. Reativável por 30 dias.
async function deactivate(currentUser, { password: plainPassword }) {
    await assertCurrentPassword(currentUser, plainPassword);

    const soleAdminGroups = await findGroupsWhereSoleAdmin(currentUser.id);
    if (soleAdminGroups.length > 0) {
        const names = soleAdminGroups.map((group) => `"${group.name}"`).join(", ");
        const error = new ValidationError({
            message: `Você é o único administrador de: ${names}.`,
            action: "Promova outro membro a administrador ou exclua esses grupos antes de excluir sua conta.",
        });
        error.groups = soleAdminGroups;
        throw error;
    }

    const deletedAt = await database.transaction(async (client) => {
        const result = await client.query({
            text: "UPDATE users SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING deleted_at;",
            values: [currentUser.id],
        });
        if (result.rowCount === 0) throw invalidCredentials();

        await client.query({
            text: `
                UPDATE memberships SET suspended_at = now(), updated_at = now()
                WHERE user_id = $1 AND left_at IS NULL AND suspended_at IS NULL;
            `,
            values: [currentUser.id],
        });
        await client.query({
            text: "DELETE FROM post_assignees WHERE user_id = $1;",
            values: [currentUser.id],
        });
        await client.query({ text: "DELETE FROM sessions WHERE user_id = $1;", values: [currentUser.id] });
        await oauth.revokeAllByUserIds([currentUser.id], { executor: client });
        await authToken.invalidateAll(currentUser.id, TYPES.CHANGE_EMAIL, { executor: client });
        await authToken.invalidateAll(currentUser.id, TYPES.VERIFY_EMAIL, { executor: client });

        return result.rows[0].deleted_at;
    });

    const deadline = reactivationDeadline(deletedAt);
    await accountEmails.sendAccountDeactivated({ to: currentUser.email, name: currentUser.name, reactivationDeadline: deadline });
    return { deletedAt, reactivationDeadline: deadline };
}

const account = {
    REACTIVATION_WINDOW_DAYS,
    EmailNotVerifiedError,
    AccountDeactivatedError,
    signup,
    requestEmailVerification,
    confirmEmail,
    login,
    logout,
    reactivateAccount,
    updateProfile,
    changePassword,
    requestPasswordReset,
    resetPassword,
    findGroupsWhereSoleAdmin,
    deactivate,
};

export default account;
