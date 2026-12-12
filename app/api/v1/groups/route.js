import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import group from "models/group.js";

export const dynamic = "force-dynamic";

// Grupos em que o usuário é membro ativo, com o papel dele e as contagens.
export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await group.listForUser(currentUser.id));
});

// Cria um grupo; quem cria vira Administrador.
export const POST = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    const created = await group.create(currentUser.id, { name: body.name, description: body.description });
    return Response.json(created, { status: 201 });
});
