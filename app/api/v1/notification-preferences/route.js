import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import notification from "models/notification.js";

// Quais notificações o usuário quer receber, por tipo (mention, assigned, new_discussion) e canal:
// { mention: { in_app, push }, assigned: {...}, new_discussion: {...} }.
// GET: as preferências (com os padrões onde a pessoa não mexeu). PATCH: um ou mais tipos; desligar `in_app` desliga o
// push daquele tipo. Responde com as preferências completas.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await notification.getPreferences(currentUser.id));
});

export const PATCH = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    return Response.json(await notification.updatePreferences(currentUser.id, body));
});
