import controller from "infra/controller.js";
import account from "models/account.js";
import authentication from "models/authentication.js";

// Troca a senha estando logado. Corpo { current_password, new_password }. Encerra as outras sessões; a atual
// continua. 400 se a senha atual estiver errada ou a nova for inválida.
export const PATCH = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const body = await controller.readJson(request);
    await account.changePassword(context, body);

    return Response.json({ message: "Senha alterada. As outras sessões foram encerradas." });
});
