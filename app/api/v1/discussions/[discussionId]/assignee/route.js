import controller from "infra/controller.js";
import { ValidationError } from "infra/errors.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// Define, troca ou remove o responsável. Corpo: { assignee_id: "<uuid>" | null }.
// Pode: Administrador do grupo, autor (Escritor+) ou responsável atual. Só com a discussão aberta.
export const dynamic = "force-dynamic";

export const PATCH = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);

    if (!("assignee_id" in body)) {
        throw new ValidationError({
            message: "Informe o responsável.",
            action: "Envie `assignee_id` com o id de um membro, ou null para remover o responsável.",
        });
    }

    return Response.json(await discussion.setAssignee(currentUser.id, discussionId, body.assignee_id));
});
