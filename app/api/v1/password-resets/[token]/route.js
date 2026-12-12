import controller from "infra/controller.js";
import account from "models/account.js";

// Cria a nova senha pelo link do e-mail. Corpo { password }. Uso único; encerra todas as sessões.
// 404 link inválido/expirado/já usado · 400 senha inválida.
export const PATCH = controller.handle(async (request, { params }) => {
    const { token } = await params;
    const body = await controller.readJson(request);
    await account.resetPassword(token, body);

    return Response.json({ message: "Senha criada. Entre com a nova senha." });
});
