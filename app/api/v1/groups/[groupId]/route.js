import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import group from "models/group.js";

export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.findForUser(currentUser.id, groupId));
});

// Edita nome e/ou descrição (Administrador, grupo não arquivado).
export const PATCH = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await group.update(currentUser.id, groupId, { name: body.name, description: body.description }));
});

// Manda para a lixeira. Corpo: `{ "confirm_name": "<nome exato do grupo>" }`.
export const DELETE = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await group.moveToTrash(currentUser.id, groupId, { confirmName: body.confirm_name }));
});
