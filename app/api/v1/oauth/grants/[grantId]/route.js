import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import oauth from "models/oauth.js";

export const dynamic = "force-dynamic";

export const DELETE = controller.handle(async (request, { params }) => {
    const { grantId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    await oauth.revokeGrant(currentUser.id, grantId);
    return new Response(null, { status: 204 });
});
