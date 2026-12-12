import { NextResponse } from "next/server";
import controller from "infra/controller.js";
import account from "models/account.js";
import authentication from "models/authentication.js";
import session from "models/session.js";
import user from "models/user.js";

// POST: login. Corpo { login, password, reactivate? }.
//   201 { user, session, reactivated } + cookie
//   401 credenciais incorretas (mensagem genérica) · 403 EmailNotVerifiedError · 403 AccountDeactivatedError
//   (com `reactivation_deadline`; repita com `reactivate: true` para reativar e entrar) · 429 muitas tentativas
export const POST = controller.handle(async (request) => {
    const body = await controller.readJson(request);
    const result = await account.login(body, request);

    const response = NextResponse.json(
        {
            user: user.toPrivateJSON(result.user),
            session: { id: result.session.id, expires_at: result.session.expires_at, created_at: result.session.created_at },
            reactivated: result.reactivated,
        },
        { status: 201 },
    );
    return authentication.setSessionCookie(response, result.session.token);
});

// GET: sessões ativas do usuário, com `current: true` na desta requisição.
export const GET = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const sessions = await session.listActiveByUserId(context.user.id);

    return Response.json(sessions.map((row) => session.toJSON(row, { currentSessionId: context.session.id })));
});

// DELETE: logout (encerra a sessão atual e apaga o cookie).
export const DELETE = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    await account.logout(context);

    return authentication.clearSessionCookie(NextResponse.json({ message: "Você saiu da sua conta." }));
});
