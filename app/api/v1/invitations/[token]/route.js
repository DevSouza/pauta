import controller from "infra/controller.js";
import { UnauthorizedError } from "infra/errors.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Dados do convite para a página /convites/[token]. Funciona sem login. `[token]` é o token do e-mail ou o id do
// convite (este só para a conta convidada). O e-mail completo só aparece para a sessão da conta convidada.
export const GET = controller.handle(async (request, { params }) => {
    const { token } = await params;
    const currentUser = await optionalUser(request);
    return Response.json(await invitation.findForInvitee(token, currentUser));
});

async function optionalUser(request) {
    try {
        return await authentication.getAuthenticatedUser(request);
    } catch (error) {
        if (error instanceof UnauthorizedError) return null;
        throw error;
    }
}
