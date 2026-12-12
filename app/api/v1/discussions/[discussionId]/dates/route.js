import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// PUT { start_date, end_date } ("AAAA-MM-DD" ou null). Admin, autor Escritor+ ou atribuído; discussão aberta.
export const dynamic = "force-dynamic";

export const PUT = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await discussion.setDates(currentUser.id, discussionId, body));
});
