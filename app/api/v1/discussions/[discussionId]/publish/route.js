import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// POST: publica o rascunho (só o autor, Escritor ou acima).
export const dynamic = "force-dynamic";

export const POST = controller.handle(async (request, { params }) => {
    const { discussionId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await discussion.publish(currentUser.id, discussionId));
});
