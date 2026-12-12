import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// Fecha ou reabre a discussão. Corpo: { status: "open" | "closed" }.
// Pode: Administrador do grupo, autor (Escritor+) ou qualquer pessoa atribuída (Comentarista+). Fechada fica somente leitura.
export const dynamic = "force-dynamic";

export const PATCH = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await discussion.setStatus(currentUser.id, discussionId, body.status));
});
