import database from "infra/database.js";
import { OAuthRequestError } from "infra/oauthController.js";
import { fetchPublicJson } from "infra/safeFetch.js";
import { isUuid } from "infra/validation.js";

// Aplicativos que pedem acesso (IAs conectadas por MCP). Duas formas de se identificar, as duas sem segredo:
// - CIMD (preferida pela especificação do MCP): o client_id é uma URL https com o JSON de metadados;
// - DCR (RFC 7591, legado): o aplicativo se registra em /api/oauth/register e recebe um client_id.

const NAME_MAX_LENGTH = 100;
const MAX_REDIRECT_URIS = 10;
const REDIRECT_URI_MAX_LENGTH = 500;
const CIMD_CACHE_SECONDS = 60 * 60;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
// Esquemas que executam código ou leem arquivos se o navegador for mandado para eles.
const FORBIDDEN_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:", "ws:", "wss:", "ftp:"]);

function parseUrl(value) {
    try {
        return new URL(value);
    } catch {
        return null;
    }
}

// https em qualquer lugar; http só na própria máquina; esquemas próprios de apps (cursor://, vscode://).
export function isAllowedRedirectUri(value) {
    if (typeof value !== "string" || value.length > REDIRECT_URI_MAX_LENGTH) return false;
    const url = parseUrl(value);
    if (!url || value.includes("#") || url.username || url.password) return false;
    if (FORBIDDEN_SCHEMES.has(url.protocol)) return false;
    if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname);
    return true;
}

// Comparação exata; só no loopback a porta pode variar (RFC 8252, 7.3: apps de terminal usam uma porta livre).
export function matchesRedirectUri(registered, requested) {
    if (!isAllowedRedirectUri(requested)) return false;
    return registered.some((candidate) => {
        if (candidate === requested) return true;
        const a = parseUrl(candidate);
        const b = parseUrl(requested);
        if (!a || !b || a.protocol !== "http:" || !LOOPBACK_HOSTS.has(a.hostname)) return false;
        a.port = "";
        b.port = "";
        return a.href === b.href;
    });
}

function parseMetadata(metadata) {
    const uris = metadata?.redirect_uris;
    if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS) {
        throw new OAuthRequestError("invalid_redirect_uri", `redirect_uris must list 1 to ${MAX_REDIRECT_URIS} URIs`);
    }
    if (!uris.every(isAllowedRedirectUri)) {
        throw new OAuthRequestError("invalid_redirect_uri", "redirect_uris must use https, http on localhost, or an app scheme");
    }

    const rawName = typeof metadata.client_name === "string" ? metadata.client_name : "";
    // Sem caracteres de controle nem de direção de texto, que disfarçariam o nome na tela de autorização.
    const name = rawName
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .trim()
        .slice(0, NAME_MAX_LENGTH);

    return { name: name || "Aplicativo sem nome", redirectUris: uris };
}

// Registro dinâmico (RFC 7591).
async function register(metadata) {
    const { name, redirectUris } = parseMetadata(metadata);
    const result = await database.query({
        text: `
            INSERT INTO oauth_clients (client_id, name, redirect_uris)
            VALUES (gen_random_uuid()::text, $1, $2)
            RETURNING *;
        `,
        values: [name, redirectUris],
    });
    return result.rows[0];
}

function isMetadataDocumentUrl(clientId) {
    const url = parseUrl(clientId);
    return Boolean(url && url.protocol === "https:" && url.pathname !== "/" && !url.hash && !url.username && !url.password);
}

async function findByClientId(clientId) {
    const result = await database.query({ text: "SELECT * FROM oauth_clients WHERE client_id = $1;", values: [clientId] });
    return result.rows[0] ?? null;
}

// Cliente pelo client_id, buscando (ou atualizando) o documento quando ele é uma URL. `null` se não existir.
async function resolve(clientId) {
    if (typeof clientId !== "string" || clientId.length > 500) return null;
    if (isUuid(clientId)) return findByClientId(clientId);
    if (!isMetadataDocumentUrl(clientId)) return null;

    const cached = await findByClientId(clientId);
    if (cached && Date.now() - new Date(cached.metadata_fetched_at).getTime() < CIMD_CACHE_SECONDS * 1000) return cached;

    let parsed;
    try {
        const document = await fetchPublicJson(clientId);
        if (document?.client_id !== clientId) return null;
        parsed = parseMetadata(document);
    } catch (error) {
        console.warn(`[oauth] metadados de ${clientId} recusados: ${error.message}`);
        return null;
    }

    const result = await database.query({
        text: `
            INSERT INTO oauth_clients (client_id, name, redirect_uris, metadata_fetched_at)
            VALUES ($1, $2, $3, now())
            ON CONFLICT (client_id) DO UPDATE
               SET name = EXCLUDED.name, redirect_uris = EXCLUDED.redirect_uris, metadata_fetched_at = now()
            RETURNING *;
        `,
        values: [clientId, parsed.name, parsed.redirectUris],
    });
    return result.rows[0];
}

const oauthClient = { register, resolve };

export default oauthClient;
