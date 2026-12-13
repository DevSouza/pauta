import oauthController from "infra/oauthController.js";
import email from "infra/email.js";
import oauth from "models/oauth.js";

// Metadados do servidor de autorização (RFC 8414).
export const dynamic = "force-dynamic";

export const GET = oauthController.handle(async () =>
    oauthController.json({
        issuer: oauth.issuer(),
        authorization_endpoint: email.appUrl("/api/oauth/authorize"),
        token_endpoint: email.appUrl("/api/oauth/token"),
        registration_endpoint: email.appUrl("/api/oauth/register"),
        revocation_endpoint: email.appUrl("/api/oauth/revoke"),
        scopes_supported: Object.values(oauth.SCOPES),
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        revocation_endpoint_auth_methods_supported: ["none"],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
    }),
);

export const OPTIONS = oauthController.preflight;
