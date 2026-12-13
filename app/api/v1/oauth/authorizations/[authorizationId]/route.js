import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import oauth from "models/oauth.js";

// Tela de autorização: GET mostra quem está pedindo; POST { approve, allow_write } responde e devolve `redirect_to`.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { authorizationId } = await params;
    await authentication.getAuthenticatedUser(request);
    return Response.json(await oauth.describeAuthorization(authorizationId));
});

export const POST = controller.handle(async (request, { params }) => {
    const { authorizationId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await oauth.decideAuthorization(currentUser.id, authorizationId, body));
});
