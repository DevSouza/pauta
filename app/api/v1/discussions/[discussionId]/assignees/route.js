import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// Define quem está atribuído à discussão. Corpo: { assignee_ids: ["<uuid>", ...] } com a lista **completa** (substitui
// a anterior; lista vazia remove todos). Até 10 membros ativos do grupo, com papel de Comentarista ou acima.
// Pode: Administrador do grupo, autor (Escritor+) ou qualquer pessoa já atribuída. Só com a discussão aberta.
export const dynamic = "force-dynamic";

export const PUT = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await discussion.setAssignees(currentUser.id, discussionId, body.assignee_ids));
});
