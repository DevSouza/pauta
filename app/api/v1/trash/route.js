import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import group from "models/group.js";

export const dynamic = "force-dynamic";

// Grupos na lixeira (menos de 30 dias) em que o usuário é Administrador ativo.
export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.listTrash(currentUser.id));
});
