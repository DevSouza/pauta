import controller from "infra/controller.js";
import account from "models/account.js";

// Confirma o e-mail (cadastro: verify_email; troca de e-mail: change_email). Link de uso único.
// 200 { type, email, email_verified: true } · 404 link inválido/expirado/já usado.
export const PATCH = controller.handle(async (request, { params }) => {
    const { token } = await params;
    const result = await account.confirmEmail(token);

    return Response.json({ type: result.type, email: result.email, email_verified: true });
});
