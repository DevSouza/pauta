import database from "infra/database.js";
import { NotFoundError } from "infra/errors.js";
import token from "models/token.js";

// Tokens de uso único enviados por e-mail (tabela auth_tokens): confirmação de cadastro, recuperação de senha e
// troca de e-mail. O texto puro só existe no link do e-mail; o banco guarda o SHA-256.

export const TYPES = Object.freeze({
    VERIFY_EMAIL: "verify_email",
    RESET_PASSWORD: "reset_password",
    CHANGE_EMAIL: "change_email",
});

// Validade de cada tipo. Recuperação de senha é curta: o link dá acesso total à conta.
export const TTL_SECONDS = Object.freeze({
    verify_email: 48 * 60 * 60,
    reset_password: 60 * 60,
    change_email: 24 * 60 * 60,
});

// `executor` é `database` ou o `client` de uma transação (os dois têm `.query({ text, values })`).
async function create(userId, type, { newEmail = null, executor = database } = {}) {
    const plainToken = token.generate();
    const result = await executor.query({
        text: `
            INSERT INTO auth_tokens (user_id, type, token_hash, new_email, expires_at)
            VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))
            RETURNING id, user_id, type, new_email, expires_at, created_at;
        `,
        values: [userId, type, token.hash(plainToken), newEmail, TTL_SECONDS[type]],
    });
    return { ...result.rows[0], token: plainToken };
}

function invalidLink() {
    return new NotFoundError({
        message: "Este link é inválido ou expirou.",
        action: "Peça um novo link e use o mais recente que chegar no seu e-mail.",
    });
}

// Marca o token como usado **e** devolve a linha numa só operação (dois cliques no mesmo link não passam os dois).
// Lança 404 para token desconhecido, já usado, expirado ou de outro tipo. Use dentro da transação que aplica o
// efeito (trocar a senha, confirmar o e-mail): se o efeito falhar, o ROLLBACK devolve o token.
async function consume(plainToken, types, { executor = database } = {}) {
    if (typeof plainToken !== "string" || plainToken.length < 20 || plainToken.length > 200) throw invalidLink();

    const result = await executor.query({
        text: `
            UPDATE auth_tokens
               SET used_at = now()
             WHERE token_hash = $1
               AND type = ANY($2::text[])
               AND used_at IS NULL
               AND expires_at > now()
            RETURNING id, user_id, type, new_email, expires_at, created_at;
        `,
        values: [token.hash(plainToken), types],
    });

    if (result.rowCount === 0) throw invalidLink();
    return result.rows[0];
}

// Invalida os tokens ainda não usados de um usuário (ex.: depois de trocar a senha, os outros links de
// recuperação deixam de valer).
async function invalidateAll(userId, type, { executor = database } = {}) {
    const result = await executor.query({
        text: "UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND type = $2 AND used_at IS NULL;",
        values: [userId, type],
    });
    return result.rowCount;
}

const authToken = {
    TYPES,
    TTL_SECONDS,
    create,
    consume,
    invalidateAll,
};

export default authToken;
