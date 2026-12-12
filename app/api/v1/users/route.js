import controller from "infra/controller.js";
import account from "models/account.js";

// Cadastro. Responde 201 com a mesma mensagem exista ou não uma conta com o e-mail (quem já tem conta recebe um
// e-mail avisando). Corpo: { name, username, email, password, next? }.
export const POST = controller.handle(async (request) => {
    const body = await controller.readJson(request);
    const { email } = await account.signup(body, request);

    return Response.json(
        {
            email,
            message: "Enviamos um link de confirmação para o seu e-mail.",
            action: "Abra o link para ativar a conta. Ele vale por 48 horas.",
        },
        { status: 201 },
    );
});
