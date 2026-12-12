import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import postRevision from "models/postRevision.js";

// GET: histórico de versões de uma discussão ou de um comentário (posts), da mais recente para a original.
// Resposta: [{ id, title? (só discussões), content_md, editor, created_at, original }]. Qualquer membro do grupo vê.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { postId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await postRevision.listForViewer(currentUser.id, postId));
});
