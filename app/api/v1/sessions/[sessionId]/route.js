import { NextResponse } from "next/server";
import controller from "infra/controller.js";
import { NotFoundError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authentication from "models/authentication.js";
import session from "models/session.js";

function sessionNotFound() {
    return new NotFoundError({ message: "Sessão não encontrada.", action: "Atualize a lista de sessões ativas." });
}

// Encerra uma sessão do próprio usuário (ex.: um celular perdido). Encerrar a atual equivale a sair.
export const DELETE = controller.handle(async (request, { params }) => {
    const { sessionId } = await params;
    const context = await authentication.getAuthenticatedContext(request);
    if (!isUuid(sessionId)) throw sessionNotFound();

    const revoked = await session.revoke(sessionId, context.user.id);
    if (!revoked) throw sessionNotFound();

    const response = NextResponse.json({ id: sessionId, message: "Sessão encerrada." });
    if (sessionId === context.session.id) authentication.clearSessionCookie(response);
    return response;
});
