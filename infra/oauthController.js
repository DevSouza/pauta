import controller from "infra/controller.js";
import { TooManyRequestsError } from "infra/errors.js";

// Endpoints OAuth chamados pelo aplicativo (registro, token, revogação e descoberta). Diferem da API do site: erros no
// formato da RFC 6749 (`error`, `error_description`), CORS liberado (clientes no navegador) e sem a checagem de
// Origin — nenhum deles usa cookie, então não há o que um site malicioso aproveitar.

export class OAuthRequestError extends Error {
    constructor(code, description, status = 400) {
        super(description);
        this.name = "OAuthRequestError";
        this.code = code;
        this.description = description;
        this.status = status;
    }
}

const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
};
const BODY_MAX_LENGTH = 16 * 1024;

function json(body, { status = 200, headers = {} } = {}) {
    return Response.json(body, { status, headers: { ...CORS_HEADERS, "Cache-Control": "no-store", ...headers } });
}

function handle(handler) {
    return async function oauthHandler(request, context) {
        try {
            return await handler(request, context);
        } catch (error) {
            if (error instanceof OAuthRequestError) {
                return json({ error: error.code, error_description: error.description }, { status: error.status });
            }
            if (error instanceof TooManyRequestsError) {
                return json(
                    { error: "temporarily_unavailable", error_description: "Too many requests" },
                    { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds ?? 60) } },
                );
            }
            return controller.errorResponse(error, request);
        }
    };
}

function preflight() {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function readBody(request) {
    const raw = await request.text();
    if (raw.length > BODY_MAX_LENGTH) throw new OAuthRequestError("invalid_request", "Body is too large", 413);
    return raw;
}

// application/x-www-form-urlencoded (token e revogação).
async function readForm(request) {
    return Object.fromEntries(new URLSearchParams(await readBody(request)));
}

async function readJson(request) {
    const raw = await readBody(request);
    try {
        const body = JSON.parse(raw);
        if (body && typeof body === "object" && !Array.isArray(body)) return body;
    } catch {
        // cai no erro abaixo
    }
    throw new OAuthRequestError("invalid_client_metadata", "Body must be a JSON object");
}

const oauthController = { handle, json, preflight, readForm, readJson };

export default oauthController;
