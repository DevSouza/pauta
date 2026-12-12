import { NextResponse } from "next/server";
import controller from "infra/controller.js";
import account from "models/account.js";
import authentication from "models/authentication.js";
import user from "models/user.js";

// GET: usuário logado (formato fixo do plano). Regrava o cookie quando a sessão foi renovada.
export const GET = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const response = NextResponse.json(user.toPrivateJSON(context.user));
    return authentication.refreshSessionCookie(response, context);
});

// PATCH: { name?, username?, email?, password? }. Trocar o e-mail exige `password` (senha atual): o novo endereço
// recebe um link e a troca só acontece ao confirmar. Resposta: usuário + `pending_email` (ou null).
export const PATCH = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const body = await controller.readJson(request);
    const result = await account.updateProfile(context.user, body);

    return Response.json({ ...user.toPrivateJSON(result.user), pending_email: result.pendingEmail });
});

// DELETE: { password }. Desativa a conta (reativável por 30 dias entrando de novo) e apaga o cookie.
// 400 se a senha estiver errada ou se for o único administrador de algum grupo.
export const DELETE = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const body = await controller.readJson(request);
    const result = await account.deactivate(context.user, body);

    const response = NextResponse.json({
        deleted_at: result.deletedAt,
        reactivation_deadline: result.reactivationDeadline,
        message: "Sua conta foi desativada.",
        action: "Para reativar, entre com seu e-mail e senha até a data limite.",
    });
    return authentication.clearSessionCookie(response);
});
