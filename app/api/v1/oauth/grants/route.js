import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import oauth from "models/oauth.js";

// Aplicativos conectados à conta e a URL do servidor MCP para conectar outros.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json({ mcp_url: oauth.resourceUrl(), grants: await oauth.listGrants(currentUser.id) });
});
