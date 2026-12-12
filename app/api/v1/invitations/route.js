import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Convites pendentes para o e-mail do usuário logado.
export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await invitation.listForUser(currentUser));
});
