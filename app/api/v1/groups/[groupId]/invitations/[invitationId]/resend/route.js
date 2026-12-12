import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Reenvia o convite com novo link e novo prazo de 7 dias. Administrador.
export const POST = controller.handle(async (request, { params }) => {
    const { groupId, invitationId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await invitation.resend(currentUser, groupId, invitationId));
});
