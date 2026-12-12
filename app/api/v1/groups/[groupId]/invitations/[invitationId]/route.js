import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Cancela um convite pendente. Administrador.
export const DELETE = controller.handle(async (request, { params }) => {
    const { groupId, invitationId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await invitation.revoke(currentUser.id, groupId, invitationId));
});
