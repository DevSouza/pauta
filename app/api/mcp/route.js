import { createMcpHandler, OAuthError, OAuthErrorCode, requireBearerAuth, validateOriginHeader } from "@modelcontextprotocol/server";
import controller from "infra/controller.js";
import email from "infra/email.js";
import mcpServer from "models/mcpServer.js";
import oauth from "models/oauth.js";
import rateLimit from "models/rateLimit.js";

// Servidor MCP (Streamable HTTP, sem sessão): cada requisição traz o token OAuth e monta o servidor daquele usuário.
export const dynamic = "force-dynamic";

const handler = createMcpHandler(({ authInfo }) => mcpServer.create(authInfo.extra), {
    legacy: "stateless",
    responseMode: "json",
    onerror: (error) => console.error("[mcp]", error),
});

const verifier = {
    async verifyAccessToken(accessToken) {
        const access = await oauth.findAccess(accessToken);
        if (!access) throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or expired token");
        return {
            token: accessToken,
            clientId: access.clientId,
            scopes: access.scopes,
            expiresAt: access.expiresAt,
            resource: new URL(oauth.resourceUrl()),
            extra: { userId: access.userId, grantId: access.grantId, canWrite: access.scopes.includes(oauth.SCOPES.WRITE) },
        };
    },
};

// Sem `requiredScopes`: o desafio 401 anunciaria esse escopo, e os clientes pedem exatamente o anunciado — toda conexão
// sairia só de leitura. Sem ele, pedem os de `scopes_supported`; todo token nosso já tem a leitura.
function authenticate(request) {
    return requireBearerAuth({
        verifier,
        resourceMetadataUrl: email.appUrl("/.well-known/oauth-protected-resource/api/mcp"),
    })(request);
}

export async function POST(request) {
    try {
        // Exigência do transporte (contra DNS rebinding): se veio Origin, tem que ser o do próprio app.
        const origin = request.headers.get("origin");
        if (origin && !validateOriginHeader(origin, [new URL(oauth.issuer()).hostname]).ok) {
            return new Response(null, { status: 403 });
        }

        const authInfo = await authenticate(request);
        if (authInfo instanceof Response) return authInfo;

        await rateLimit.consume(`mcp:grant:${authInfo.extra.grantId}`, { limit: 120, windowSeconds: 60 });
        return await handler.fetch(request, { authInfo });
    } catch (error) {
        return controller.errorResponse(error, request);
    }
}

// Sem sessão nem stream aberto pelo servidor.
function methodNotAllowed() {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
