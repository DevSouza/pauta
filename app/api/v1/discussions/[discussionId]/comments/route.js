import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import comment from "models/comment.js";

// GET: comentários da discussão (mais antigos primeiro), com as permissões de cada um para o usuário.
// POST: novo comentário { content_md } (Comentarista+, discussão aberta, grupo não arquivado).
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await comment.listByDiscussion(currentUser.id, discussionId));
});

export const POST = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await comment.create(currentUser.id, discussionId, body), { status: 201 });
});
