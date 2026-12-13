import oauthController from "infra/oauthController.js";
import { getClientIp } from "infra/validation.js";
import oauthClient from "models/oauthClient.js";
import rateLimit from "models/rateLimit.js";

// Registro dinâmico de clientes (RFC 7591). Aberto por definição: o limite por IP segura o abuso.
export const dynamic = "force-dynamic";

export const POST = oauthController.handle(async (request) => {
    await rateLimit.consume(`oauth-register:ip:${getClientIp(request)}`, { limit: 20, windowSeconds: 60 * 60 });
    const client = await oauthClient.register(await oauthController.readJson(request));

    return oauthController.json(
        {
            client_id: client.client_id,
            client_id_issued_at: Math.floor(client.created_at.getTime() / 1000),
            client_name: client.name,
            redirect_uris: client.redirect_uris,
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
            token_endpoint_auth_method: "none",
        },
        { status: 201 },
    );
});

export const OPTIONS = oauthController.preflight;
