import { createHash, timingSafeEqual } from "node:crypto";
import database from "infra/database.js";
import email from "infra/email.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { OAuthRequestError } from "infra/oauthController.js";
import { isUuid } from "infra/validation.js";
import oauthClient, { matchesRedirectUri } from "models/oauthClient.js";
import token from "models/token.js";

// Servidor de autorização OAuth 2.1 do conector MCP: código de autorização + PKCE (S256), clientes públicos.
// A conexão (oauth_grants) age em nome do usuário: as permissões de cada ação continuam nos models.

export const SCOPES = Object.freeze({ READ: "pauta:read", WRITE: "pauta:write" });
export const ACCESS_TOKEN_SECONDS = 60 * 60;
const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;
const REQUEST_SECONDS = 10 * 60;
const CODE_SECONDS = 2 * 60;
const STATE_MAX_LENGTH = 2000;

// Emissor (RFC 8414) e identificador do servidor MCP (RFC 8707).
const issuer = () => email.appUrl("/").replace(/\/$/, "");
const resourceUrl = () => email.appUrl("/api/mcp");

function assertResource(resource) {
    if (resource && resource.replace(/\/$/, "") !== resourceUrl()) {
        throw new OAuthRequestError("invalid_target", "Unknown resource");
    }
}

function redirectWith(redirectUri, params) {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries({ ...params, iss: issuer() })) {
        if (value !== null && value !== undefined) url.searchParams.set(key, value);
    }
    return url.href;
}

// ---------- Pedido de autorização ----------

// Devolve `{ authorizationId }` (mostrar a tela), `{ redirect }` (erro devolvido ao aplicativo) ou `null` quando o
// cliente ou o redirect_uri não valem — aí não se pode redirecionar para lugar nenhum.
async function startAuthorization(params) {
    const client = await oauthClient.resolve(params.client_id);
    if (!client || !matchesRedirectUri(client.redirect_uris, params.redirect_uri)) return null;

    const state = params.state ?? null;
    const fail = (error, description) => ({
        redirect: redirectWith(params.redirect_uri, { error, error_description: description, state }),
    });

    if (state && state.length > STATE_MAX_LENGTH) return fail("invalid_request", "state is too long");
    if (params.response_type !== "code") return fail("unsupported_response_type", "Only response_type=code is supported");
    if (params.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(params.code_challenge ?? "")) {
        return fail("invalid_request", "PKCE with code_challenge_method=S256 is required");
    }
    try {
        assertResource(params.resource);
    } catch (error) {
        return fail(error.code, error.description);
    }

    // Sem `scope`, o pedido é de tudo; a pessoa ainda pode liberar só a leitura na tela.
    const requested = (params.scope ?? "").split(" ").filter(Boolean);
    const scopes = requested.length === 0 || requested.includes(SCOPES.WRITE) ? [SCOPES.READ, SCOPES.WRITE] : [SCOPES.READ];

    const result = await database.query({
        text: `
            INSERT INTO oauth_authorizations (client_id, redirect_uri, state, code_challenge, scopes, expires_at)
            VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))
            RETURNING id;
        `,
        values: [client.id, params.redirect_uri, state, params.code_challenge, scopes, REQUEST_SECONDS],
    });
    return { authorizationId: result.rows[0].id };
}

function authorizationNotFound() {
    return new NotFoundError({
        message: "Este pedido de conexão não vale mais.",
        action: "Volte ao aplicativo e conecte de novo.",
    });
}

async function findPending(authorizationId) {
    if (!isUuid(authorizationId)) throw authorizationNotFound();
    const result = await database.query({
        text: `
            SELECT a.id, a.redirect_uri, a.state, a.scopes, c.client_id, c.name AS client_name
            FROM oauth_authorizations a
            JOIN oauth_clients c ON c.id = a.client_id
            WHERE a.id = $1 AND a.user_id IS NULL AND a.expires_at > now();
        `,
        values: [authorizationId],
    });
    if (result.rowCount === 0) throw authorizationNotFound();
    return result.rows[0];
}

// Só o CIMD tem um domínio conferível (o do próprio client_id).
function clientDomain(clientId) {
    return clientId.startsWith("https://") ? new URL(clientId).host : null;
}

// O que a tela de autorização mostra. O nome é o que o aplicativo diz; o destino é o que dá para conferir.
async function describeAuthorization(authorizationId) {
    const pending = await findPending(authorizationId);
    const redirect = new URL(pending.redirect_uri);
    return {
        client_name: pending.client_name,
        client_domain: clientDomain(pending.client_id),
        redirect_target: redirect.protocol === "http:" || redirect.protocol === "https:" ? redirect.host : redirect.protocol,
        can_request_write: pending.scopes.includes(SCOPES.WRITE),
    };
}

// Resposta da pessoa. Devolve a URL do aplicativo para onde o navegador deve ir.
async function decideAuthorization(userId, authorizationId, { approve, allow_write: allowWrite } = {}) {
    if (typeof approve !== "boolean") {
        throw new ValidationError({ message: "Diga se autoriza ou não.", action: "Envie `approve` como verdadeiro ou falso." });
    }
    const pending = await findPending(authorizationId);

    if (!approve) {
        await database.query({ text: "DELETE FROM oauth_authorizations WHERE id = $1 AND user_id IS NULL;", values: [pending.id] });
        return { redirect_to: redirectWith(pending.redirect_uri, { error: "access_denied", state: pending.state }) };
    }

    const scopes = allowWrite === true && pending.scopes.includes(SCOPES.WRITE) ? [SCOPES.READ, SCOPES.WRITE] : [SCOPES.READ];
    const code = token.generate();
    const updated = await database.query({
        text: `
            UPDATE oauth_authorizations
            SET user_id = $2, code_hash = $3, scopes = $4, expires_at = now() + make_interval(secs => $5)
            WHERE id = $1 AND user_id IS NULL AND expires_at > now();
        `,
        values: [pending.id, userId, token.hash(code), scopes, CODE_SECONDS],
    });
    if (updated.rowCount === 0) throw authorizationNotFound();

    return { redirect_to: redirectWith(pending.redirect_uri, { code, state: pending.state }) };
}

// ---------- Tokens ----------

function invalidGrant() {
    return new OAuthRequestError("invalid_grant", "The code or token is invalid, expired or already used");
}

async function issueTokens(client, grantId, scopes) {
    const accessToken = `pauta_at_${token.generate()}`;
    const refreshToken = `pauta_rt_${token.generate()}`;
    await client.query({
        text: `
            INSERT INTO oauth_tokens (grant_id, type, token_hash, expires_at)
            VALUES ($1, 'access', $2, now() + make_interval(secs => $3)),
                   ($1, 'refresh', $4, now() + make_interval(secs => $5));
        `,
        values: [grantId, token.hash(accessToken), ACCESS_TOKEN_SECONDS, token.hash(refreshToken), REFRESH_TOKEN_SECONDS],
    });
    return {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_SECONDS,
        refresh_token: refreshToken,
        scope: scopes.join(" "),
    };
}

function verifierMatches(codeVerifier, codeChallenge) {
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier ?? "")) return false;
    const computed = Buffer.from(createHash("sha256").update(codeVerifier).digest("base64url"));
    const expected = Buffer.from(codeChallenge);
    return computed.length === expected.length && timingSafeEqual(computed, expected);
}

async function exchangeCode(params) {
    assertResource(params.resource);
    if (!params.code || !params.client_id) throw new OAuthRequestError("invalid_request", "code and client_id are required");

    // Recusas devolvem null em vez de lançar dentro da transação, para o DELETE do reuso ser gravado.
    const tokens = await database.transaction(async (client) => {
        const found = await client.query({
            text: `
                SELECT a.*, a.expires_at <= now() AS expired, c.client_id AS public_client_id, u.deleted_at AS user_deleted_at
                FROM oauth_authorizations a
                JOIN oauth_clients c ON c.id = a.client_id
                JOIN users u ON u.id = a.user_id
                WHERE a.code_hash = $1
                FOR UPDATE OF a;
            `,
            values: [token.hash(params.code)],
        });
        const authorization = found.rows[0];
        if (!authorization || authorization.public_client_id !== params.client_id) return null;

        // Código apresentado duas vezes: alguém o interceptou. Derruba a conexão criada com ele.
        if (authorization.used_at) {
            await client.query({ text: "DELETE FROM oauth_grants WHERE id = $1;", values: [authorization.grant_id] });
            return null;
        }
        if (
            authorization.expired ||
            authorization.user_deleted_at ||
            authorization.redirect_uri !== params.redirect_uri ||
            !verifierMatches(params.code_verifier, authorization.code_challenge)
        ) {
            return null;
        }

        const grant = await client.query({
            text: "INSERT INTO oauth_grants (user_id, client_id, scopes) VALUES ($1, $2, $3) RETURNING id;",
            values: [authorization.user_id, authorization.client_id, authorization.scopes],
        });
        await client.query({
            text: "UPDATE oauth_authorizations SET used_at = now(), grant_id = $2 WHERE id = $1;",
            values: [authorization.id, grant.rows[0].id],
        });
        return issueTokens(client, grant.rows[0].id, authorization.scopes);
    });

    if (!tokens) throw invalidGrant();
    return tokens;
}

async function refresh(params) {
    assertResource(params.resource);
    if (!params.refresh_token || !params.client_id) {
        throw new OAuthRequestError("invalid_request", "refresh_token and client_id are required");
    }

    const tokens = await database.transaction(async (client) => {
        const found = await client.query({
            text: `
                SELECT t.id, t.used_at, t.expires_at <= now() AS expired, g.id AS grant_id, g.scopes,
                       c.client_id AS public_client_id, u.deleted_at AS user_deleted_at
                FROM oauth_tokens t
                JOIN oauth_grants g ON g.id = t.grant_id
                JOIN oauth_clients c ON c.id = g.client_id
                JOIN users u ON u.id = g.user_id
                WHERE t.token_hash = $1 AND t.type = 'refresh'
                FOR UPDATE OF t;
            `,
            values: [token.hash(params.refresh_token)],
        });
        const current = found.rows[0];
        if (!current || current.public_client_id !== params.client_id) return null;

        // Refresh token reusado: uma das duas cópias vazou. Derruba a conexão inteira.
        if (current.used_at) {
            await client.query({ text: "DELETE FROM oauth_grants WHERE id = $1;", values: [current.grant_id] });
            return null;
        }
        if (current.expired || current.user_deleted_at) return null;

        await client.query({ text: "UPDATE oauth_tokens SET used_at = now() WHERE id = $1;", values: [current.id] });
        await client.query({ text: "UPDATE oauth_grants SET last_used_at = now() WHERE id = $1;", values: [current.grant_id] });
        return issueTokens(client, current.grant_id, current.scopes);
    });

    if (!tokens) throw invalidGrant();
    return tokens;
}

// Token de acesso válido → quem é e o que pode. `null` se não valer.
async function findAccess(accessToken) {
    const result = await database.query({
        text: `
            SELECT g.id AS grant_id, g.user_id, g.scopes, c.client_id, floor(extract(epoch FROM t.expires_at))::int AS expires_at
            FROM oauth_tokens t
            JOIN oauth_grants g ON g.id = t.grant_id
            JOIN oauth_clients c ON c.id = g.client_id
            JOIN users u ON u.id = g.user_id
            WHERE t.token_hash = $1 AND t.type = 'access' AND t.expires_at > now() AND u.deleted_at IS NULL;
        `,
        values: [token.hash(accessToken)],
    });
    const row = result.rows[0];
    if (!row) return null;

    // No máximo uma escrita por minuto para o "último uso" da tela de conexões.
    await database.query({
        text: "UPDATE oauth_grants SET last_used_at = now() WHERE id = $1 AND last_used_at < now() - interval '1 minute';",
        values: [row.grant_id],
    });
    return { grantId: row.grant_id, userId: row.user_id, scopes: row.scopes, clientId: row.client_id, expiresAt: row.expires_at };
}

// RFC 7009: o aplicativo desconecta. Token desconhecido não é erro.
async function revokeToken(params) {
    if (!params.token) throw new OAuthRequestError("invalid_request", "token is required");
    await database.query({
        text: `
            DELETE FROM oauth_grants g
            USING oauth_tokens t, oauth_clients c
            WHERE t.grant_id = g.id AND c.id = g.client_id AND t.token_hash = $1 AND c.client_id = $2;
        `,
        values: [token.hash(params.token), params.client_id ?? ""],
    });
}

// ---------- Conexões do usuário ----------

async function listGrants(userId) {
    const result = await database.query({
        text: `
            SELECT g.id, g.scopes, g.created_at, g.last_used_at, c.client_id, c.name
            FROM oauth_grants g
            JOIN oauth_clients c ON c.id = g.client_id
            WHERE g.user_id = $1
            ORDER BY g.last_used_at DESC;
        `,
        values: [userId],
    });
    return result.rows.map((row) => ({
        id: row.id,
        client_name: row.name,
        client_domain: clientDomain(row.client_id),
        can_write: row.scopes.includes(SCOPES.WRITE),
        created_at: row.created_at,
        last_used_at: row.last_used_at,
    }));
}

async function revokeGrant(userId, grantId) {
    const result = isUuid(grantId)
        ? await database.query({ text: "DELETE FROM oauth_grants WHERE id = $1 AND user_id = $2;", values: [grantId, userId] })
        : { rowCount: 0 };
    if (result.rowCount === 0) {
        throw new NotFoundError({ message: "Conexão não encontrada.", action: "Ela já pode ter sido removida." });
    }
}

// Troca ou recuperação de senha, desativação e anonimização: derruba as conexões e os códigos ainda não usados.
// `executor` = o client da transação em andamento.
async function revokeAllByUserIds(userIds, { executor }) {
    await executor.query({ text: "DELETE FROM oauth_authorizations WHERE user_id = ANY($1::uuid[]);", values: [userIds] });
    await executor.query({ text: "DELETE FROM oauth_grants WHERE user_id = ANY($1::uuid[]);", values: [userIds] });
}

// Rotina diária.
async function deleteExpired() {
    await database.query("DELETE FROM oauth_authorizations WHERE expires_at <= now() - interval '1 day';");
    const tokens = await database.query("DELETE FROM oauth_tokens WHERE expires_at <= now();");
    // Conexão sem nenhum token válido não volta mais.
    await database.query("DELETE FROM oauth_grants g WHERE NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.grant_id = g.id);");
    await database.query(`
        DELETE FROM oauth_clients c
         WHERE c.created_at <= now() - interval '30 days'
           AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM oauth_authorizations a WHERE a.client_id = c.id);
    `);
    return tokens.rowCount;
}

const oauth = {
    SCOPES,
    issuer,
    resourceUrl,
    startAuthorization,
    describeAuthorization,
    decideAuthorization,
    exchangeCode,
    refresh,
    findAccess,
    revokeToken,
    listGrants,
    revokeGrant,
    revokeAllByUserIds,
    deleteExpired,
};

export default oauth;
