import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import notification from "models/notification.js";

// GET: notificações do usuário ({ unread, notifications }). POST: marca todas como lidas.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await notification.list(currentUser.id));
});

export const POST = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    await notification.markAllRead(currentUser.id);
    return new Response(null, { status: 204 });
});
