import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import comment from "models/comment.js";

// PATCH: edita o próprio comentário { content_md } (discussão aberta).
// DELETE: exclusão lógica pelo autor (discussão aberta) ou pelo Administrador do grupo (moderação).
export const dynamic = "force-dynamic";

export const PATCH = controller.handle(async (request, { params }) => {
    const { commentId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await comment.update(currentUser.id, commentId, body));
});

export const DELETE = controller.handle(async (request, { params }) => {
    const { commentId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    await comment.remove(currentUser.id, commentId);
    return new Response(null, { status: 204 });
});
