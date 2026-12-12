import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import membership from "models/membership.js";

export const dynamic = "force-dynamic";

// Membros ativos do grupo (qualquer membro pode ver).
export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await membership.list(currentUser.id, groupId));
});
