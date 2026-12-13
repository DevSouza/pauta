import oauthController from "infra/oauthController.js";
import oauth from "models/oauth.js";

// Metadados do recurso protegido (RFC 9728): diz ao cliente MCP quem emite os tokens de /api/mcp.
export const dynamic = "force-dynamic";

export const GET = oauthController.handle(async () =>
    oauthController.json({
        resource: oauth.resourceUrl(),
        authorization_servers: [oauth.issuer()],
        scopes_supported: Object.values(oauth.SCOPES),
        bearer_methods_supported: ["header"],
        resource_name: "Pauta",
    }),
);

export const OPTIONS = oauthController.preflight;
