import controller from "infra/controller.js";
import account from "models/account.js";

// Pede um link para criar nova senha. Corpo { email }. Resposta sempre igual, exista ou não a conta.
export const POST = controller.handle(async (request) => {
    const body = await controller.readJson(request);
    await account.requestPasswordReset(body, request);

    return Response.json({
        message: "Se houver uma conta com este e-mail, enviamos um link para criar uma nova senha.",
        action: "O link vale por 1 hora. Confira também a caixa de spam.",
    });
});
