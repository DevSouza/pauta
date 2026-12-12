import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import group from "models/group.js";

export const dynamic = "force-dynamic";

// Arquiva o grupo (somente leitura para todos). Administrador.
export const POST = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.archive(currentUser.id, groupId));
});

// Desarquiva. Administrador.
export const DELETE = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.unarchive(currentUser.id, groupId));
});
