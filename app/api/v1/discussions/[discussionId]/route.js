import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// GET: a discussão com autor, pessoas atribuídas, histórico, papel do usuário no grupo e permissões calculadas para a UI.
// PATCH: { title?, content_md? } (autor Escritor+ ou Administrador; bloqueado com a discussão fechada).
// DELETE: exclusão lógica (autor Escritor+ ou Administrador).
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await discussion.findOneForViewer(currentUser.id, discussionId));
});

export const PATCH = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await discussion.update(currentUser.id, discussionId, body));
});

export const DELETE = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    await discussion.remove(currentUser.id, discussionId);
    return new Response(null, { status: 204 });
});
