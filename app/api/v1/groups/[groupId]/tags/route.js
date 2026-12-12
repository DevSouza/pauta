import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import tag from "models/tag.js";

// GET: tags do grupo (qualquer membro). POST: cadastra { name, color? } (Administrador).
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await tag.listByGroup(currentUser.id, groupId));
});

export const POST = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await tag.create(currentUser.id, groupId, body), { status: 201 });
});
