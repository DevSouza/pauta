import controller from "infra/controller.js";
import account from "models/account.js";

// Reenvia o link de confirmação do cadastro. Corpo: { email } ou { login } (e-mail ou username), next? opcional.
// Resposta sempre igual, exista ou não a conta.
export const POST = controller.handle(async (request) => {
    const body = await controller.readJson(request);
    await account.requestEmailVerification(body, request);

    return Response.json({
        message: "Se houver uma conta aguardando confirmação, enviamos um novo link para o e-mail dela.",
        action: "Confira sua caixa de entrada e o spam. Use o link mais recente.",
    });
});
