import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import membership from "models/membership.js";

export const dynamic = "force-dynamic";

// Altera o papel de um membro. Corpo: `{ "role": "reader" | "commenter" | "writer" | "admin" }`. Administrador.
export const PATCH = controller.handle(async (request, { params }) => {
    const { groupId, userId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await membership.changeRole(currentUser.id, groupId, userId, body.role));
});

// Remove o membro (Administrador) ou, se `userId` for o próprio usuário, sai do grupo.
export const DELETE = controller.handle(async (request, { params }) => {
    const { groupId, userId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await membership.remove(currentUser.id, groupId, userId));
});
