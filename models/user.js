import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import password from "models/password.js";

// Usuários: validação, busca e formatos de resposta. Os fluxos da conta (cadastro, login, troca de senha,
// desativação...) ficam em models/account.js. Dono: fase 2A.
//
// Estados de uma conta:
// - ativa:        deleted_at IS NULL
// - desativada:   deleted_at IS NOT NULL AND anonymized_at IS NULL (reativável por 30 dias)
// - anonimizada:  anonymized_at IS NOT NULL (email, username e password_hash = NULL)

export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/;
// Validação pragmática: algo@algo.algo, sem espaços. A confirmação por e-mail é a validação de verdade.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SELECT_COLUMNS = `
    id, username, email, name, password_hash, email_verified_at,
    created_at, updated_at, deleted_at, anonymized_at
`;

export function normalizeEmail(email) {
    return typeof email === "string" ? email.trim().toLowerCase() : email;
}

function validateEmail(email) {
    if (typeof email !== "string" || email.length > 254 || !EMAIL_REGEX.test(email)) {
        throw new ValidationError({ message: "Informe um e-mail válido.", action: "Confira o endereço de e-mail." });
    }
}

function validateUsername(username) {
    if (typeof username !== "string" || !USERNAME_REGEX.test(username)) {
        throw new ValidationError({
            message: "O username precisa ter de 3 a 30 caracteres: letras sem acento, números ou _.",
            action: "Escolha outro username.",
        });
    }
}

function validateName(name) {
    if (typeof name !== "string" || name.trim().length === 0 || name.trim().length > 100) {
        throw new ValidationError({ message: "Informe um nome de até 100 caracteres.", action: "Confira o nome." });
    }
}

function validatePassword(plainPassword) {
    if (typeof plainPassword !== "string" || plainPassword.length < password.MIN_LENGTH || plainPassword.length > password.MAX_LENGTH) {
        throw new ValidationError({
            message: `A senha precisa ter de ${password.MIN_LENGTH} a ${password.MAX_LENGTH} caracteres.`,
            action: "Escolha outra senha.",
        });
    }
}

// Cria um usuário com e-mail ainda não confirmado. Lança ValidationError para dados inválidos e para e-mail ou
// username já em uso (inclusive por conta desativada, que ainda pode ser reativada).
async function create({ username, email, name, password: plainPassword }) {
    const normalizedEmail = normalizeEmail(email);
    validateUsername(username);
    validateEmail(normalizedEmail);
    validateName(name);
    validatePassword(plainPassword);

    await assertEmailAvailable(normalizedEmail);
    await assertUsernameAvailable(username);

    const passwordHash = await password.hash(plainPassword);

    try {
        const result = await database.query({
            text: `
                INSERT INTO users (username, email, name, password_hash)
                VALUES ($1, $2, $3, $4)
                RETURNING ${SELECT_COLUMNS};
            `,
            values: [username, normalizedEmail, name.trim(), passwordHash],
        });
        return result.rows[0];
    } catch (error) {
        // Corrida: outra requisição usou o mesmo e-mail/username entre a checagem e o INSERT.
        if (database.isUniqueViolation(error, "users_email_unique")) throw emailInUse();
        if (database.isUniqueViolation(error, "users_username_unique")) throw usernameInUse();
        throw error;
    }
}

// INSERT com o hash já calculado (models/account.js calcula o hash antes de decidir o caminho do cadastro, para o
// tempo de resposta não revelar se o e-mail já existe). Não valida nem checa disponibilidade: quem chama faz isso.
async function insertWithHash({ username, email, name, passwordHash }, { executor = database } = {}) {
    try {
        const result = await executor.query({
            text: `
                INSERT INTO users (username, email, name, password_hash)
                VALUES ($1, $2, $3, $4)
                RETURNING ${SELECT_COLUMNS};
            `,
            values: [username, normalizeEmail(email), name.trim(), passwordHash],
        });
        return result.rows[0];
    } catch (error) {
        if (database.isUniqueViolation(error, "users_email_unique")) throw emailInUse();
        if (database.isUniqueViolation(error, "users_username_unique")) throw usernameInUse();
        throw error;
    }
}

function emailInUse() {
    return new ValidationError({ message: "Este e-mail já está em uso.", action: "Use outro e-mail ou recupere sua senha." });
}

function usernameInUse() {
    return new ValidationError({ message: "Este username já está em uso.", action: "Escolha outro username." });
}

async function assertEmailAvailable(normalizedEmail, { exceptUserId } = {}) {
    const result = await database.query({
        text: `SELECT 1 FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1;`,
        values: [normalizedEmail, exceptUserId ?? null],
    });
    if (result.rowCount > 0) throw emailInUse();
}

async function assertUsernameAvailable(username, { exceptUserId } = {}) {
    const result = await database.query({
        text: `SELECT 1 FROM users WHERE lower(username) = lower($1) AND anonymized_at IS NULL AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1;`,
        values: [username, exceptUserId ?? null],
    });
    if (result.rowCount > 0) throw usernameInUse();
}

function userNotFound() {
    return new NotFoundError({ message: "Usuário não encontrado.", action: "Verifique se os dados estão corretos." });
}

// Qualquer estado (ativa, desativada ou anonimizada).
async function findOneById(id) {
    if (!isUuid(id)) throw userNotFound();
    const result = await database.query({ text: `SELECT ${SELECT_COLUMNS} FROM users WHERE id = $1;`, values: [id] });
    if (result.rowCount === 0) throw userNotFound();
    return result.rows[0];
}

// Ativa ou desativada (não anonimizada). Devolve null se não existir: quem chama decide se isso é 404, 401 ou
// "se o e-mail existir, enviaremos um link".
async function findOneByEmail(email) {
    const result = await database.query({
        text: `SELECT ${SELECT_COLUMNS} FROM users WHERE lower(email) = $1 AND anonymized_at IS NULL LIMIT 1;`,
        values: [normalizeEmail(email)],
    });
    return result.rows[0] ?? null;
}

async function findOneByUsername(username) {
    const result = await database.query({
        text: `SELECT ${SELECT_COLUMNS} FROM users WHERE lower(username) = lower($1) AND anonymized_at IS NULL LIMIT 1;`,
        values: [username],
    });
    return result.rows[0] ?? null;
}

// E-mail ou username (o campo de login aceita os dois).
async function findOneByLogin(login) {
    if (typeof login !== "string" || !login.trim()) return null;
    return login.includes("@") ? findOneByEmail(login) : findOneByUsername(login.trim());
}

// Formato do próprio usuário (GET /api/v1/user). Fixo pelo plano.
function toPrivateJSON(userRow) {
    return {
        id: userRow.id,
        username: userRow.username,
        name: userRow.name,
        email: userRow.email,
        email_verified_at: userRow.email_verified_at,
        created_at: userRow.created_at,
    };
}

// Formato de outro usuário (autor, responsável, membro). Nunca expõe e-mail.
// - conta desativada: nome com `deactivated: true` (a UI mostra "conta desativada");
// - conta anonimizada: "Usuário removido".
function toPublicJSON(userRow) {
    if (!userRow) return null;
    if (userRow.anonymized_at) {
        return { id: userRow.id, username: null, name: "Usuário removido", deactivated: true, removed: true };
    }
    return {
        id: userRow.id,
        username: userRow.username,
        name: userRow.name,
        deactivated: Boolean(userRow.deleted_at),
        removed: false,
    };
}

const user = {
    USERNAME_REGEX,
    normalizeEmail,
    validateEmail,
    validateUsername,
    validateName,
    validatePassword,
    create,
    insertWithHash,
    SELECT_COLUMNS,
    assertEmailAvailable,
    assertUsernameAvailable,
    findOneById,
    findOneByEmail,
    findOneByUsername,
    findOneByLogin,
    toPrivateJSON,
    toPublicJSON,
};

export default user;
