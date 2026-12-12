import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Recusa o convite (token do e-mail ou id). Exige sessão da conta convidada, com e-mail confirmado.
export const POST = controller.handle(async (request, { params }) => {
    const { token } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await invitation.decline(token, currentUser));
});
