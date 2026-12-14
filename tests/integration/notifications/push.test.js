import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { startPushServer } from "tests/pushServer.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase } from "../discussions/helpers.js";

let push;

beforeAll(async () => {
    await prepareDatabase();
    push = await startPushServer();
});

afterAll(() => push.close());

const subscribe = (cookie, subscription) => call("/api/v1/push-subscriptions", { method: "POST", cookie, body: subscription });

async function usernameOf(userId) {
    return (await database.query({ text: "SELECT username FROM users WHERE id = $1;", values: [userId] })).rows[0].username;
}

async function subscriptionsOf(userId) {
    return (await database.query({ text: "SELECT endpoint FROM push_subscriptions WHERE user_id = $1;", values: [userId] })).rows;
}

describe("GET /api/v1/push-subscriptions", () => {
    test("devolve a chave pública VAPID para quem está logado", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        const response = await call("/api/v1/push-subscriptions", { cookie });
        expect(response.status).toBe(200);
        expect(response.body.public_key).toBe(process.env.VAPID_PUBLIC_KEY);
    });

    test("sem sessão: 401", async () => {
        expect((await call("/api/v1/push-subscriptions")).status).toBe(401);
    });
});

describe("POST /api/v1/push-subscriptions", () => {
    test("só aceita endereços dos serviços de push dos navegadores", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();
        const keys = push.createDevice().subscription.keys;

        for (const endpoint of [
            "https://exemplo.com/push/1",
            "http://fcm.googleapis.com/fcm/send/abc",
            "https://fcm.googleapis.com.exemplo.com/abc",
            "https://fcm.googleapis.com:8443/abc",
            "http://localhost:3000/api/v1/user",
            "nada",
        ]) {
            const response = await subscribe(cookie, { endpoint, keys });
            expect(response.status).toBe(400);
        }
        expect((await subscribe(cookie, { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "x y", auth: "z" } })).status).toBe(
            400,
        );

        const accepted = await subscribe(cookie, { endpoint: "https://web.push.apple.com/QGuQyavXutnMH", keys });
        expect(accepted.status).toBe(204);
        expect(await subscriptionsOf(user.id)).toEqual([{ endpoint: "https://web.push.apple.com/QGuQyavXutnMH" }]);

        // Não deixa a assinatura "real" para os outros testes.
        await call("/api/v1/push-subscriptions", { method: "DELETE", cookie, body: { endpoint: "https://web.push.apple.com/QGuQyavXutnMH" } });
        expect(await subscriptionsOf(user.id)).toEqual([]);
    });

    test("o mesmo navegador em outra conta passa a assinatura para a conta nova", async () => {
        const first = await orchestrator.createAuthenticatedUser();
        const second = await orchestrator.createAuthenticatedUser();
        const device = push.createDevice();

        await subscribe(first.cookie, device.subscription);
        await subscribe(second.cookie, device.subscription);

        expect(await subscriptionsOf(first.user.id)).toEqual([]);
        expect(await subscriptionsOf(second.user.id)).toHaveLength(1);
    });
});

describe("push de menção", () => {
    test("quem foi mencionado recebe no aparelho; o autor e os outros, não", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const mentioned = push.createDevice();
        const authorDevice = push.createDevice();
        const otherDevice = push.createDevice();
        await subscribe(commenter.cookie, mentioned.subscription);
        await subscribe(writer.cookie, authorDevice.subscription);
        await subscribe(reader.cookie, otherDevice.subscription);

        const discussion = await createDiscussion(group.id, writer.cookie, {
            title: "Reembolso de viagens",
            content_md: `@${await usernameOf(commenter.user.id)} pode revisar? @${await usernameOf(writer.user.id)}`,
        });

        const [message] = await push.waitFor(mentioned, 1);
        expect(message.headers.urgency).toBe("high");
        expect(message.headers.authorization).toMatch(/^vapid t=.+, k=.+$/);
        expect(message.payload).toEqual({
            title: "Bruno Escritor mencionou você",
            body: `Reembolso de viagens #${discussion.number} · Financeiro`,
            url: `/grupos/${group.id}/discussoes/${discussion.id}#post-${discussion.id}`,
            tag: `mention-${discussion.id}`,
            notification_id: expect.any(String),
        });

        const inbox = (await call("/api/v1/notifications", { cookie: commenter.cookie })).body;
        expect(inbox.notifications[0].id).toBe(message.payload.notification_id);

        await push.settle();
        expect(authorDevice.messages).toEqual([]);
        expect(otherDevice.messages).toEqual([]);
        expect(mentioned.messages).toHaveLength(1);
    });

    test("menção em comentário avisa uma vez só, mesmo editando o texto", async () => {
        const { group, writer, commenter } = await createScenario();
        const device = push.createDevice();
        await subscribe(writer.cookie, device.subscription);
        const discussion = await createDiscussion(group.id, writer.cookie, { title: "Novo fornecedor" });

        const text = `@${await usernameOf(writer.user.id)} veja isto`;
        const comment = await createComment(discussion.id, commenter.cookie, text);
        const [message] = await push.waitFor(device, 1);
        expect(message.payload).toMatchObject({
            title: "Carla Comentarista mencionou você",
            body: `Em um comentário de Novo fornecedor #${discussion.number} · Financeiro`,
            url: `/grupos/${group.id}/discussoes/${discussion.id}#post-${comment.id}`,
        });

        await call(`/api/v1/comments/${comment.id}`, { method: "PATCH", cookie: commenter.cookie, body: { content_md: `${text}, por favor` } });
        await push.settle();
        expect(device.messages).toHaveLength(1);
    });

    test("depois de sair da conta, aquele aparelho não recebe mais", async () => {
        const { group, writer, commenter } = await createScenario();
        const device = push.createDevice();
        await subscribe(commenter.cookie, device.subscription);

        const logout = await call("/api/v1/sessions", { method: "DELETE", cookie: commenter.cookie });
        expect(logout.status).toBe(200);
        expect(await subscriptionsOf(commenter.user.id)).toEqual([]);

        await createDiscussion(group.id, writer.cookie, { content_md: `@${await usernameOf(commenter.user.id)}` });
        await push.settle();
        expect(device.messages).toEqual([]);
    });

    test("assinatura cancelada no navegador (410) é apagada", async () => {
        const { group, writer, commenter } = await createScenario();
        const device = push.createDevice();
        await subscribe(commenter.cookie, device.subscription);
        push.markGone(device);

        await createDiscussion(group.id, writer.cookie, { content_md: `@${await usernameOf(commenter.user.id)}` });

        const deadline = Date.now() + 10_000;
        while ((await subscriptionsOf(commenter.user.id)).length > 0 && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        expect(await subscriptionsOf(commenter.user.id)).toEqual([]);
    });

    test("DELETE desativa: o aparelho para de receber", async () => {
        const { group, writer, commenter } = await createScenario();
        const device = push.createDevice();
        await subscribe(commenter.cookie, device.subscription);

        const removed = await call("/api/v1/push-subscriptions", {
            method: "DELETE",
            cookie: commenter.cookie,
            body: { endpoint: device.subscription.endpoint },
        });
        expect(removed.status).toBe(204);

        await createDiscussion(group.id, writer.cookie, { content_md: `@${await usernameOf(commenter.user.id)}` });
        await push.settle();
        expect(device.messages).toEqual([]);
    });
});
