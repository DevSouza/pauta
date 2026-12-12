import database from "infra/database.js";
import email from "infra/email.js";
import { ForbiddenError, NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import { invitationEmail } from "emails/invitations.js";
import authorization, { ROLES } from "models/authorization.js";
import rateLimit from "models/rateLimit.js";
import token from "models/token.js";
import user, { normalizeEmail } from "models/user.js";

// Convites por e-mail (proposta.md, seção 3.3).
//
// - Só Administradores convidam, cancelam e reenviam (grupo não arquivado para convidar/reenviar).
// - Valem 7 dias. O link carrega o token; o banco guarda só o hash.
// - No máximo um convite pendente por e-mail em cada grupo: convidar de novo renova o existente (novo token, novo
//   prazo, papel atualizado) e reenvia o e-mail. O link antigo deixa de funcionar.
// - Só a conta com o mesmo e-mail (sem diferenciar maiúsculas), com e-mail confirmado, aceita ou recusa.
// - Aceitar reaproveita a participação antiga (left_at) em vez de criar outra.
//
// Os endpoints de resposta (`/api/v1/invitations/[token]/...`) aceitam o **token** do e-mail ou o **id** do
// convite (UUID). O id serve para a lista "Meus convites", que não tem o token; nos dois casos a sessão precisa ser
// da conta convidada.

export const VALIDITY_DAYS = 7;
const INVITES_PER_GROUP_PER_HOUR = 30;

// ---------- Helpers ----------

function invitationNotFound() {
    return new NotFoundError({
        message: "Convite não encontrado.",
        action: "Confira o link do e-mail ou peça um novo convite a um administrador do grupo.",
    });
}

// "ana.souza@exemplo.com" → "a••••••••@exemplo.com"
function maskEmail(address) {
    const [local, domain] = String(address).split("@");
    if (!domain) return "•••";
    return `${local.slice(0, 1)}${"•".repeat(Math.max(3, local.length - 1))}@${domain}`;
}

function isExpired(row) {
    return new Date(row.expires_at).getTime() <= Date.now();
}

// Estado efetivo: um convite "pending" com prazo vencido é "expired" (a rotina diária grava isso no banco depois).
function effectiveStatus(row) {
    if (row.status === "pending" && isExpired(row)) return "expired";
    return row.status;
}

function newExpiresAt() {
    return new Date(Date.now() + VALIDITY_DAYS * 24 * 60 * 60 * 1000);
}

function inviteLink(plainToken) {
    return email.appUrl(`/convites/${plainToken}`);
}

function validateRole(role) {
    if (!authorization.isValidRole(role)) {
        throw new ValidationError({
            message: "Papel inválido.",
            action: "Escolha entre Leitor, Comentarista, Escritor e Administrador.",
        });
    }
}

function validateInviteEmail(address) {
    const normalized = normalizeEmail(address);
    user.validateEmail(normalized);
    return normalized;
}

async function sendInvitationEmail({ to, groupName, inviterName, role, plainToken, expiresAt }) {
    const message = invitationEmail({ groupName, inviterName, role, link: inviteLink(plainToken), expiresAt });
    await email.send({ to, ...message });
}

const INVITATION_COLUMNS = `
    i.id, i.group_id, i.email, i.role, i.status, i.expires_at, i.responded_at, i.created_at, i.updated_at,
    i.invited_by, inv.username AS inviter_username, inv.name AS inviter_name,
    inv.deleted_at AS inviter_deleted_at, inv.anonymized_at AS inviter_anonymized_at
`;

function inviterOf(row) {
    return user.toPublicJSON({
        id: row.invited_by,
        username: row.inviter_username,
        name: row.inviter_name,
        deleted_at: row.inviter_deleted_at,
        anonymized_at: row.inviter_anonymized_at,
    });
}

// Formato visto pelos Administradores do grupo.
function toAdminJSON(row) {
    return {
        id: row.id,
        group_id: row.group_id,
        email: row.email,
        role: row.role,
        status: effectiveStatus(row),
        expires_at: row.expires_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        invited_by: inviterOf(row),
    };
}

// ---------- Administradores do grupo ----------

// Convida (ou renova o convite pendente). Devolve `{ invitation, renewed }`.
async function create(currentUser, groupId, { email: address, role }) {
    const { group } = await authorization.requireGroupAccess(currentUser.id, groupId, { minRole: ROLES.ADMIN });
    const normalizedEmail = validateInviteEmail(address);
    validateRole(role);

    // Quem já participa (inclusive com a conta desativada, que volta ao reativar) não precisa de convite.
    const memberResult = await database.query({
        text: `
            SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1 AND m.left_at IS NULL AND u.anonymized_at IS NULL AND lower(u.email) = $2;
        `,
        values: [groupId, normalizedEmail],
    });
    if (memberResult.rowCount > 0) {
        throw new ValidationError({
            message: "Esta pessoa já faz parte do grupo.",
            action: "Para mudar o papel dela, use a lista de membros.",
        });
    }

    await rateLimit.consume(`invite:group:${groupId}`, { limit: INVITES_PER_GROUP_PER_HOUR, windowSeconds: 60 * 60 });

    const plainToken = token.generate();
    const expiresAt = newExpiresAt();

    // Renova o pendente (vencido ou não) ou cria um novo. O índice único parcial garante um só pendente.
    const renewed = await database.query({
        text: `
            UPDATE invitations
               SET role = $3, token_hash = $4, expires_at = $5, invited_by = $6, created_at = now(), updated_at = now()
             WHERE group_id = $1 AND lower(email) = $2 AND status = 'pending'
            RETURNING id;
        `,
        values: [groupId, normalizedEmail, role, token.hash(plainToken), expiresAt, currentUser.id],
    });

    let invitationId;
    if (renewed.rowCount > 0) {
        invitationId = renewed.rows[0].id;
    } else {
        try {
            const inserted = await database.query({
                text: `
                    INSERT INTO invitations (group_id, invited_by, email, role, token_hash, expires_at)
                    VALUES ($1, $2, $3, $4, $5, $6) RETURNING id;
                `,
                values: [groupId, currentUser.id, normalizedEmail, role, token.hash(plainToken), expiresAt],
            });
            invitationId = inserted.rows[0].id;
        } catch (error) {
            if (database.isUniqueViolation(error, "invitations_pending_unique")) {
                throw new ValidationError({
                    message: "Já existe um convite pendente para este e-mail.",
                    action: "Atualize a lista de convites e use a opção de reenviar.",
                });
            }
            throw error;
        }
    }

    await sendInvitationEmail({
        to: normalizedEmail,
        groupName: group.name,
        inviterName: currentUser.name,
        role,
        plainToken,
        expiresAt,
    });

    return { invitation: await findOneForAdmin(groupId, invitationId), renewed: renewed.rowCount > 0 };
}

async function findOneForAdmin(groupId, invitationId) {
    const result = await database.query({
        text: `
            SELECT ${INVITATION_COLUMNS}
            FROM invitations i JOIN users inv ON inv.id = i.invited_by
            WHERE i.group_id = $1 AND i.id = $2;
        `,
        values: [groupId, invitationId],
    });
    if (result.rowCount === 0) throw invitationNotFound();
    return toAdminJSON(result.rows[0]);
}

// Convites pendentes do grupo (inclusive vencidos, para o Administrador reenviar).
async function listForGroup(currentUserId, groupId) {
    await authorization.requireGroupAccess(currentUserId, groupId, { minRole: ROLES.ADMIN, allowArchived: true });

    const result = await database.query({
        text: `
            SELECT ${INVITATION_COLUMNS}
            FROM invitations i JOIN users inv ON inv.id = i.invited_by
            WHERE i.group_id = $1 AND i.status = 'pending'
            ORDER BY i.created_at DESC;
        `,
        values: [groupId],
    });
    return result.rows.map(toAdminJSON);
}

// Cancela um convite pendente. Vale também em grupo arquivado (só diminui o acesso).
async function revoke(currentUserId, groupId, invitationId) {
    await authorization.requireGroupAccess(currentUserId, groupId, { minRole: ROLES.ADMIN, allowArchived: true });
    if (!isUuid(invitationId)) throw invitationNotFound();

    const result = await database.query({
        text: `
            UPDATE invitations SET status = 'revoked', responded_at = now(), updated_at = now()
            WHERE group_id = $1 AND id = $2 AND status = 'pending'
            RETURNING id;
        `,
        values: [groupId, invitationId],
    });
    if (result.rowCount === 0) throw invitationNotFound();

    return findOneForAdmin(groupId, invitationId);
}

// Reenvia: novo token e novo prazo de 7 dias.
async function resend(currentUser, groupId, invitationId) {
    const { group } = await authorization.requireGroupAccess(currentUser.id, groupId, { minRole: ROLES.ADMIN });
    if (!isUuid(invitationId)) throw invitationNotFound();

    await rateLimit.consume(`invite:group:${groupId}`, { limit: INVITES_PER_GROUP_PER_HOUR, windowSeconds: 60 * 60 });

    const plainToken = token.generate();
    const expiresAt = newExpiresAt();

    const result = await database.query({
        text: `
            UPDATE invitations
               SET token_hash = $3, expires_at = $4, updated_at = now()
             WHERE group_id = $1 AND id = $2 AND status = 'pending'
            RETURNING email, role;
        `,
        values: [groupId, invitationId, token.hash(plainToken), expiresAt],
    });
    if (result.rowCount === 0) throw invitationNotFound();

    const { email: to, role } = result.rows[0];
    await sendInvitationEmail({ to, groupName: group.name, inviterName: currentUser.name, role, plainToken, expiresAt });

    return findOneForAdmin(groupId, invitationId);
}

// ---------- Pessoa convidada ----------

const PUBLIC_COLUMNS = `
    ${INVITATION_COLUMNS},
    g.name AS group_name, g.description AS group_description, g.deleted_at AS group_deleted_at,
    g.archived_at AS group_archived_at
`;

// Convite pelo token do e-mail ou pelo id. `null` se não existir (ou se o grupo foi para a lixeira).
async function findByTokenOrId(tokenOrId) {
    if (typeof tokenOrId !== "string" || !tokenOrId) return null;
    const byId = isUuid(tokenOrId);

    const result = await database.query({
        text: `
            SELECT ${PUBLIC_COLUMNS}
            FROM invitations i
            JOIN users inv ON inv.id = i.invited_by
            JOIN groups g ON g.id = i.group_id
            WHERE ${byId ? "i.id = $1" : "i.token_hash = $1"};
        `,
        values: [byId ? tokenOrId : token.hash(tokenOrId)],
    });

    const row = result.rows[0];
    if (!row || row.group_deleted_at) return null;
    return row;
}

function toInviteeJSON(row, { showEmail }) {
    return {
        id: row.id,
        status: effectiveStatus(row),
        role: row.role,
        expires_at: row.expires_at,
        group: { id: row.group_id, name: row.group_name, description: row.group_description, archived: Boolean(row.group_archived_at) },
        invited_by: inviterOf(row),
        email: showEmail ? row.email : null,
        email_hint: maskEmail(row.email),
    };
}

// Dados da página pública /convites/[token]. Por token: qualquer um com o link vê o grupo, quem convidou e o papel;
// o e-mail completo só aparece para a sessão da conta convidada (os outros veem `email_hint`). Por id: só a conta
// convidada (os outros recebem 404, para não revelar convites).
async function findForInvitee(tokenOrId, currentUser) {
    const row = await findByTokenOrId(tokenOrId);
    if (!row) throw invitationNotFound();

    const emailMatches = Boolean(currentUser?.email) && normalizeEmail(currentUser.email) === normalizeEmail(row.email);
    if (isUuid(tokenOrId) && !emailMatches) throw invitationNotFound();

    let hasAccount = false;
    if (!currentUser || !emailMatches) {
        const account = await database.query({
            text: "SELECT 1 FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL LIMIT 1;",
            values: [normalizeEmail(row.email)],
        });
        hasAccount = account.rowCount > 0;
    } else {
        hasAccount = true;
    }

    return {
        ...toInviteeJSON(row, { showEmail: emailMatches }),
        email_matches: emailMatches,
        has_account: hasAccount,
    };
}

// Convites pendentes (não vencidos) para o e-mail do usuário logado.
async function listForUser(currentUser) {
    const result = await database.query({
        text: `
            SELECT ${PUBLIC_COLUMNS}
            FROM invitations i
            JOIN users inv ON inv.id = i.invited_by
            JOIN groups g ON g.id = i.group_id
            WHERE lower(i.email) = $1 AND i.status = 'pending' AND i.expires_at > now() AND g.deleted_at IS NULL
            ORDER BY i.created_at DESC;
        `,
        values: [normalizeEmail(currentUser.email)],
    });
    return result.rows.map((row) => toInviteeJSON(row, { showEmail: true }));
}

// Garante que o convite pode ser respondido por `currentUser`. Devolve a linha.
function assertRespondable(row, currentUser) {
    if (!row) throw invitationNotFound();

    if (normalizeEmail(currentUser.email) !== normalizeEmail(row.email)) {
        throw new ForbiddenError({
            message: "Este convite foi enviado para outro e-mail.",
            action: `Entre com a conta do e-mail ${maskEmail(row.email)} para responder.`,
        });
    }
    if (!currentUser.email_verified_at) {
        throw new ForbiddenError({
            message: "Confirme seu e-mail antes de responder ao convite.",
            action: "Abra o link de confirmação que enviamos para o seu e-mail.",
        });
    }

    const status = effectiveStatus(row);
    const messages = {
        expired: ["Este convite expirou.", "Peça um novo convite a um administrador do grupo."],
        accepted: ["Este convite já foi aceito.", "Abra o grupo pela sua lista de grupos."],
        declined: ["Este convite já foi recusado.", "Se mudou de ideia, peça um novo convite a um administrador do grupo."],
        revoked: ["Este convite foi cancelado.", "Peça um novo convite a um administrador do grupo."],
    };
    if (status !== "pending") {
        const [message, action] = messages[status] ?? ["Este convite não está mais disponível.", "Peça um novo convite."];
        throw new ValidationError({ message, action });
    }
    return row;
}

// Aceita: entra no grupo com o papel do convite (ou volta, reaproveitando a participação antiga). Se já for membro
// ativo, mantém o papel atual. Devolve o grupo com o papel.
async function accept(tokenOrId, currentUser) {
    const row = assertRespondable(await findByTokenOrId(tokenOrId), currentUser);

    await database.transaction(async (client) => {
        // Trava o convite: duas abas aceitando ao mesmo tempo não duplicam nada.
        const locked = await client.query({
            text: "SELECT status, expires_at FROM invitations WHERE id = $1 FOR UPDATE;",
            values: [row.id],
        });
        if (locked.rows[0]?.status !== "pending" || isExpired(locked.rows[0])) {
            throw new ValidationError({ message: "Este convite não está mais disponível.", action: "Atualize a página." });
        }

        await client.query({
            text: `
                INSERT INTO memberships (group_id, user_id, role)
                VALUES ($1, $2, $3)
                ON CONFLICT (group_id, user_id) DO UPDATE
                   SET role = EXCLUDED.role, left_at = NULL, suspended_at = NULL, joined_at = now(), updated_at = now()
                 WHERE memberships.left_at IS NOT NULL;
            `,
            values: [row.group_id, currentUser.id, row.role],
        });

        await client.query({
            text: `
                UPDATE invitations
                   SET status = 'accepted', accepted_user_id = $2, responded_at = now(), updated_at = now()
                 WHERE id = $1;
            `,
            values: [row.id, currentUser.id],
        });
    });

    return { group_id: row.group_id, group_name: row.group_name, status: "accepted" };
}

async function decline(tokenOrId, currentUser) {
    const row = assertRespondable(await findByTokenOrId(tokenOrId), currentUser);

    const result = await database.query({
        text: `
            UPDATE invitations SET status = 'declined', responded_at = now(), updated_at = now()
            WHERE id = $1 AND status = 'pending'
            RETURNING id;
        `,
        values: [row.id],
    });
    if (result.rowCount === 0) {
        throw new ValidationError({ message: "Este convite não está mais disponível.", action: "Atualize a página." });
    }

    return { group_id: row.group_id, group_name: row.group_name, status: "declined" };
}

const invitation = {
    VALIDITY_DAYS,
    create,
    listForGroup,
    revoke,
    resend,
    findForInvitee,
    listForUser,
    accept,
    decline,
};

export default invitation;
