import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import notification from "models/notification.js";

// PATCH: marca uma notificação do usuário como lida.
export const dynamic = "force-dynamic";

export const PATCH = controller.handle(async (request, { params }) => {
    const { notificationId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    await notification.markRead(currentUser.id, notificationId);
    return new Response(null, { status: 204 });
});
