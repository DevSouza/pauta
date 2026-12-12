import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// Membros que podem ser responsáveis por discussões do grupo: ativos e com papel Comentarista ou acima.
// Resposta: [{ user: { id, username, name, deactivated, removed }, role }].
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await discussion.listEligibleAssignees(currentUser.id, groupId));
});
