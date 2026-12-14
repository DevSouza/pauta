// Service worker do Pauta: só notificações push (sem cache offline). Registrado por components/pwa/ServiceWorker.js.
//
// O servidor manda (models/pushSubscription.js): { title, body, url, tag, notification_id }.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
    let data = {};
    try {
        data = event.data ? event.data.json() : {};
    } catch {
        data = { body: event.data ? event.data.text() : "" };
    }

    event.waitUntil(
        self.registration.showNotification(data.title || "Pauta", {
            body: data.body || "",
            icon: "/icons/192",
            badge: "/icons/badge",
            tag: data.tag,
            data: { url: data.url || "/notificacoes", notificationId: data.notification_id },
        }),
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const { url, notificationId } = event.notification.data || {};
    const target = new URL(url || "/notificacoes", self.location.origin);
    // Só abre páginas do próprio Pauta.
    if (target.origin !== self.location.origin) return;

    event.waitUntil(
        (async () => {
            if (notificationId) {
                // Marca como lida (mesmo efeito de abrir pela página de notificações). Sem sessão, só ignora.
                await fetch(`/api/v1/notifications/${notificationId}`, { method: "PATCH", credentials: "same-origin" }).catch(() => {});
            }

            const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
            const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
            if (existing) {
                try {
                    await existing.focus();
                    return await existing.navigate(target.href);
                } catch {
                    // Janela que este service worker não controla: abre outra.
                }
            }
            return self.clients.openWindow(target.href);
        })(),
    );
});
