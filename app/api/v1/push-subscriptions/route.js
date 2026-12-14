import controller from "infra/controller.js";
import webPush from "infra/webPush.js";
import authentication from "models/authentication.js";
import pushSubscription from "models/pushSubscription.js";

// Notificações push neste aparelho.
//   GET    { public_key } (chave VAPID para o navegador assinar; null = push desligado no servidor)
//   POST   { endpoint, keys: { p256dh, auth } } (a PushSubscription do navegador) → 204
//   DELETE { endpoint } → 204
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request) => {
    await authentication.getAuthenticatedUser(request);
    return Response.json({ public_key: webPush.publicKey() });
});

export const POST = controller.handle(async (request) => {
    const context = await authentication.getAuthenticatedContext(request);
    const body = await controller.readJson(request);
    await pushSubscription.subscribe({ userId: context.user.id, sessionId: context.session.id, userAgent: request.headers.get("user-agent") }, body);
    return new Response(null, { status: 204 });
});

export const DELETE = controller.handle(async (request) => {
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    await pushSubscription.unsubscribe(currentUser.id, body);
    return new Response(null, { status: 204 });
});
