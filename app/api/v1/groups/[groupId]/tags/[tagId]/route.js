import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import tag from "models/tag.js";

// PATCH { name?, color? } e DELETE: Administrador. Excluir tira a tag de todas as discussões.
export const dynamic = "force-dynamic";

export const PATCH = controller.handle(async (request, { params }) => {
    const { groupId, tagId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await tag.update(currentUser.id, groupId, tagId, body));
});

export const DELETE = controller.handle(async (request, { params }) => {
    const { groupId, tagId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    await tag.remove(currentUser.id, groupId, tagId);
    return new Response(null, { status: 204 });
});
