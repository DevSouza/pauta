import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import group from "models/group.js";

export const dynamic = "force-dynamic";

// Restaura da lixeira: Administrador ativo do grupo, em até 30 dias após a exclusão.
export const POST = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.restore(currentUser.id, groupId));
});
