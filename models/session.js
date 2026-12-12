import database from "infra/database.js";
import { UnauthorizedError } from "infra/errors.js";
import token from "models/token.js";

// Sessões de login: 30 dias, renovadas com o uso (no máximo uma escrita por hora por sessão).

export const EXPIRATION_IN_MILLISECONDS = 30 * 24 * 60 * 60 * 1000;
const RENEW_AFTER_MILLISECONDS = 60 * 60 * 1000;

function newExpiresAt() {
    return new Date(Date.now() + EXPIRATION_IN_MILLISECONDS);
}

// Cria a sessão e devolve a linha + o `token` em texto puro (só existe aqui; vai para o cookie).
async function create(userId, { ip, userAgent } = {}) {
    const sessionToken = token.generate();

    const result = await database.query({
        text: `
            INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, user_id, expires_at, ip, user_agent, created_at, last_used_at;
        `,
        values: [userId, token.hash(sessionToken), newExpiresAt(), ip?.slice(0, 64) ?? null, userAgent?.slice(0, 512) ?? null],
    });

    return { ...result.rows[0], token: sessionToken };
}

// Sessão válida (não expirada, de conta ativa) para o token do cookie, ou UnauthorizedError.
async function findOneValidByToken(sessionToken) {
    if (!sessionToken) throw sessionNotFound();

    const result = await database.query({
        text: `
            SELECT s.id, s.user_id, s.expires_at, s.ip, s.user_agent, s.created_at, s.last_used_at
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $1
              AND s.expires_at > now()
              AND u.deleted_at IS NULL
            LIMIT 1;
        `,
        values: [token.hash(sessionToken)],
    });

    if (result.rowCount === 0) throw sessionNotFound();
    return result.rows[0];
}

function sessionNotFound() {
    return new UnauthorizedError({
        message: "Sua sessão expirou ou não é válida.",
        action: "Entre novamente para continuar.",
    });
}

// Estende a validade se a última renovação tiver mais de uma hora. Devolve a sessão (renovada ou não) e
// `renewed`, para quem quiser regravar o cookie com o novo prazo.
async function renewIfNeeded(sessionRow) {
    const lastUsed = new Date(sessionRow.last_used_at).getTime();
    if (Date.now() - lastUsed < RENEW_AFTER_MILLISECONDS) {
        return { session: sessionRow, renewed: false };
    }

    const result = await database.query({
        text: `
            UPDATE sessions SET expires_at = $2, last_used_at = now()
            WHERE id = $1
            RETURNING id, user_id, expires_at, ip, user_agent, created_at, last_used_at;
        `,
        values: [sessionRow.id, newExpiresAt()],
    });

    return { session: result.rows[0] ?? sessionRow, renewed: result.rowCount > 0 };
}

async function listActiveByUserId(userId) {
    const result = await database.query({
        text: `
            SELECT id, user_id, expires_at, ip, user_agent, created_at, last_used_at
            FROM sessions
            WHERE user_id = $1 AND expires_at > now()
            ORDER BY last_used_at DESC;
        `,
        values: [userId],
    });
    return result.rows;
}

// Encerra uma sessão do próprio usuário. Devolve true se existia.
async function revoke(sessionId, userId) {
    const result = await database.query({
        text: "DELETE FROM sessions WHERE id = $1 AND user_id = $2;",
        values: [sessionId, userId],
    });
    return result.rowCount > 0;
}

// Encerra todas as sessões do usuário (troca/recuperação de senha, desativação de conta), opcionalmente mantendo
// a sessão atual. Devolve quantas foram encerradas.
async function revokeAllByUserId(userId, { exceptSessionId } = {}) {
    const result = await database.query({
        text: "DELETE FROM sessions WHERE user_id = $1 AND ($2::uuid IS NULL OR id <> $2::uuid);",
        values: [userId, exceptSessionId ?? null],
    });
    return result.rowCount;
}

async function deleteExpired() {
    const result = await database.query("DELETE FROM sessions WHERE expires_at <= now();");
    return result.rowCount;
}

// Formato público (lista "sessões ativas"). `current` marca a sessão da própria requisição.
function toJSON(sessionRow, { currentSessionId } = {}) {
    return {
        id: sessionRow.id,
        ip: sessionRow.ip,
        user_agent: sessionRow.user_agent,
        created_at: sessionRow.created_at,
        last_used_at: sessionRow.last_used_at,
        expires_at: sessionRow.expires_at,
        current: sessionRow.id === currentSessionId,
    };
}

const session = {
    EXPIRATION_IN_MILLISECONDS,
    create,
    findOneValidByToken,
    renewIfNeeded,
    listActiveByUserId,
    revoke,
    revokeAllByUserId,
    deleteExpired,
    toJSON,
};

export default session;
