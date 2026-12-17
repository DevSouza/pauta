import orchestrator from "tests/orchestrator.js";
import { startPushServer } from "tests/pushServer.js";
import { call, createDiscussion, createScenario, prepareDatabase } from "../discussions/helpers.js";

let push;

beforeAll(async () => {
    await prepareDatabase();
    push = await startPushServer();
});

afterAll(() => push.close());

const inbox = async (cookie) => (await call("/api/v1/notifications", { cookie })).body;
const kinds = async (cookie) => (await inbox(cookie)).notifications.map((item) => item.type);
const assign = (discussionId, cookie, ids) =>
    call(`/api/v1/discussions/${discussionId}/assignees`, { method: "PUT", cookie, body: { assignee_ids: ids } });
const setPreferences = (cookie, body) => call("/api/v1/notification-preferences", { method: "PATCH", cookie, body });
const subscribe = (cookie, device) => call("/api/v1/push-subscriptions", { method: "POST", cookie, body: device.subscription });

describe("nova discussão no grupo", () => {
    test("avisa os membros ativos, menos o autor; quem foi mencionado ou atribuído recebe só esse aviso", async () => {
        const { group, admin, writer, commenter, otherCommenter, reader, outsider } = await createScenario();
        const username = (await call("/api/v1/user", { cookie: otherCommenter.cookie })).body.username;

        const discussion = await createDiscussion(group.id, writer.cookie, {
            title: "Trocar o fornecedor",
            content_md: `@${username} pode olhar?`,
            assignee_ids: [commenter.user.id],
        });

        const readerInbox = await inbox(reader.cookie);
        expect(readerInbox.unread).toBe(1);
        expect(readerInbox.notifications[0]).toMatchObject({
            type: "new_discussion",
            post_id: discussion.id,
            actor: { id: writer.user.id },
            group: { id: group.id, name: "Financeiro" },
            discussion: { id: discussion.id, number: discussion.number, title: "Trocar o fornecedor" },
        });
        expect(await kinds(admin.cookie)).toEqual(["new_discussion"]);
        expect(await kinds(commenter.cookie)).toEqual(["assigned"]);
        expect(await kinds(otherCommenter.cookie)).toEqual(["mention"]);
        expect(await kinds(writer.cookie)).toEqual([]);
        expect(await kinds(outsider.cookie)).toEqual([]);
    });

    test("rascunho não avisa ninguém; ao publicar, avisa o grupo e os atribuídos", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const draft = await createDiscussion(group.id, writer.cookie, { draft: true, assignee_ids: [commenter.user.id] });
        await assign(draft.id, writer.cookie, [commenter.user.id]);
        expect(await kinds(reader.cookie)).toEqual([]);
        expect(await kinds(commenter.cookie)).toEqual([]);

        expect((await call(`/api/v1/discussions/${draft.id}/publish`, { method: "POST", cookie: writer.cookie })).status).toBe(200);
        expect(await kinds(reader.cookie)).toEqual(["new_discussion"]);
        expect(await kinds(commenter.cookie)).toEqual(["assigned"]);
    });
});

describe("atribuição", () => {
    test("avisa quem entrou (menos quem atribuiu), apaga o aviso não lido de quem saiu e avisa de novo ao reatribuir", async () => {
        const { group, admin, writer, commenter, otherCommenter } = await createScenario();
        const discussion = await createDiscussion(group.id, writer.cookie);
        const assignedTo = async (cookie) => (await inbox(cookie)).notifications.filter((item) => item.type === "assigned");

        expect((await assign(discussion.id, writer.cookie, [commenter.user.id, writer.user.id])).status).toBe(200);
        expect(await assignedTo(commenter.cookie)).toEqual([expect.objectContaining({ actor: expect.objectContaining({ id: writer.user.id }) })]);
        expect(await assignedTo(writer.cookie)).toEqual([]);

        await assign(discussion.id, writer.cookie, [otherCommenter.user.id]);
        expect(await assignedTo(commenter.cookie)).toEqual([]);
        expect(await assignedTo(otherCommenter.cookie)).toHaveLength(1);

        const [first] = await assignedTo(otherCommenter.cookie);
        await call(`/api/v1/notifications/${first.id}`, { method: "PATCH", cookie: otherCommenter.cookie });
        await assign(discussion.id, admin.cookie, []);
        await assign(discussion.id, admin.cookie, [otherCommenter.user.id]);
        const again = await assignedTo(otherCommenter.cookie);
        expect(again).toHaveLength(1);
        expect(again[0]).toMatchObject({ read_at: null, actor: { id: admin.user.id } });
    });

    test("virar Leitor tira a atribuição e o aviso ainda não lido", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const discussion = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });
        expect(await kinds(commenter.cookie)).toEqual(["assigned"]);

        const changed = await call(`/api/v1/groups/${group.id}/members/${commenter.user.id}`, {
            method: "PATCH",
            cookie: admin.cookie,
            body: { role: "reader" },
        });
        expect(changed.status).toBe(200);
        expect(await kinds(commenter.cookie)).toEqual([]);
        expect((await call(`/api/v1/discussions/${discussion.id}`, { cookie: commenter.cookie })).body.assignees).toEqual([]);
    });
});

describe("/api/v1/notification-preferences", () => {
    test("GET devolve os padrões; PATCH muda só o que veio e desligar o aviso no Pauta desliga o push", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        const defaults = await call("/api/v1/notification-preferences", { cookie });
        expect(defaults.status).toBe(200);
        expect(defaults.body).toEqual({
            mention: { in_app: true, push: true },
            assigned: { in_app: true, push: true },
            new_discussion: { in_app: true, push: false },
        });

        const updated = await setPreferences(cookie, { new_discussion: { push: true }, mention: { in_app: false, push: true } });
        expect(updated.status).toBe(200);
        expect(updated.body).toEqual({
            mention: { in_app: false, push: false },
            assigned: { in_app: true, push: true },
            new_discussion: { in_app: true, push: true },
        });
        expect((await call("/api/v1/notification-preferences", { cookie })).body).toEqual(updated.body);
    });

    test("tipo desconhecido, valor que não é booleano ou corpo vazio: 400; sem sessão: 401", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        expect((await setPreferences(cookie, { comment: { in_app: false } })).status).toBe(400);
        expect((await setPreferences(cookie, { mention: { in_app: "não" } })).status).toBe(400);
        expect((await setPreferences(cookie, { mention: true })).status).toBe(400);
        expect((await setPreferences(cookie, {})).status).toBe(400);
        expect((await call("/api/v1/notification-preferences")).status).toBe(401);
        expect((await setPreferences(undefined, { mention: { in_app: false } })).status).toBe(401);
    });

    test("com o aviso desligado, aquele tipo não aparece; os outros continuam", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        await setPreferences(reader.cookie, { new_discussion: { in_app: false } });
        await setPreferences(commenter.cookie, { assigned: { in_app: false } });

        await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });
        expect(await kinds(reader.cookie)).toEqual([]);
        // Sem o aviso de atribuição, recebe o de discussão nova.
        expect(await kinds(commenter.cookie)).toEqual(["new_discussion"]);
    });
});

describe("push dos novos tipos", () => {
    test("atribuição manda push; discussão nova só para quem ligou o push dela", async () => {
        const { group, writer, commenter, reader, otherCommenter } = await createScenario();
        const assigneeDevice = push.createDevice();
        const readerDevice = push.createDevice();
        const quietDevice = push.createDevice();
        await subscribe(commenter.cookie, assigneeDevice);
        await subscribe(reader.cookie, readerDevice);
        await subscribe(otherCommenter.cookie, quietDevice);
        await setPreferences(reader.cookie, { new_discussion: { push: true } });

        const discussion = await createDiscussion(group.id, writer.cookie, { title: "Cartão corporativo", assignee_ids: [commenter.user.id] });

        const [assigned] = await push.waitFor(assigneeDevice, 1);
        expect(assigned.payload).toEqual({
            title: "Bruno Escritor atribuiu você a uma discussão",
            body: `Cartão corporativo #${discussion.number} · Financeiro`,
            url: `/grupos/${group.id}/discussoes/${discussion.id}#post-${discussion.id}`,
            tag: `assigned-${discussion.id}`,
            notification_id: expect.any(String),
        });
        const [created] = await push.waitFor(readerDevice, 1);
        expect(created.payload).toMatchObject({ title: "Nova discussão de Bruno Escritor", tag: `new_discussion-${discussion.id}` });

        await push.settle();
        expect(quietDevice.messages).toEqual([]);
        expect(assigneeDevice.messages).toHaveLength(1);
    });

    test("push desligado para menção: aparece no Pauta, mas não chega ao aparelho", async () => {
        const { group, writer, commenter } = await createScenario();
        const device = push.createDevice();
        await subscribe(commenter.cookie, device);
        await setPreferences(commenter.cookie, { mention: { push: false } });
        const username = (await call("/api/v1/user", { cookie: commenter.cookie })).body.username;

        await createDiscussion(group.id, writer.cookie, { content_md: `@${username}` });
        expect(await kinds(commenter.cookie)).toEqual(["mention"]);
        await push.settle();
        expect(device.messages).toEqual([]);
    });
});
