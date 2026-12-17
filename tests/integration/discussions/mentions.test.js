import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase } from "./helpers.js";

beforeAll(prepareDatabase);

const detail = async (id, cookie) => (await call(`/api/v1/discussions/${id}`, { cookie })).body;
const edit = (id, cookie, content_md) => call(`/api/v1/discussions/${id}`, { method: "PATCH", cookie, body: { content_md } });
const inbox = async (cookie) => (await call("/api/v1/notifications", { cookie })).body;

async function usernameOf(userId) {
    return (await database.query({ text: "SELECT username FROM users WHERE id = $1;", values: [userId] })).rows[0].username;
}

describe("citação #N vale o que existia quando foi escrita", () => {
    test("#N de discussão futura nunca vira citação, nem depois de editar; um #N novo vale", async () => {
        const { group, writer } = await createScenario();
        const first = await createDiscussion(group.id, writer.cookie, { content_md: "Depende da #2" });
        expect(first.references).toEqual([]);

        const second = await createDiscussion(group.id, writer.cookie, { content_md: "Continua a #1" });
        expect(second.number).toBe(2);
        expect(second.references).toEqual([1]);
        expect((await detail(first.id, writer.cookie)).references).toEqual([]);

        const edited = await edit(first.id, writer.cookie, "Depende da #2, texto novo");
        expect(edited.body.references).toEqual([]);

        const removed = await edit(first.id, writer.cookie, "sem citação");
        expect(removed.body.references).toEqual([]);
        const again = await edit(first.id, writer.cookie, "agora sim #2");
        expect(again.body.references).toEqual([2]);
    });

    test("#N escolhido na lista passa a valer, mesmo já estando no texto", async () => {
        const { group, writer, commenter } = await createScenario();
        const first = await createDiscussion(group.id, writer.cookie, { content_md: "Depende da #2" });
        const comment = await createComment(first.id, commenter.cookie, "ver #2");
        await createDiscussion(group.id, writer.cookie);
        const patch = (path, cookie, content_md) => call(path, { method: "PATCH", cookie, body: { content_md, picked_references: [2, 99, "x"] } });

        // Texto igual: passa a citar sem criar versão.
        const same = await patch(`/api/v1/discussions/${first.id}`, writer.cookie, "Depende da #2");
        expect(same.body).toMatchObject({ references: [2], edited: false });

        const changed = await patch(`/api/v1/comments/${comment.id}`, commenter.cookie, "ver #2 de novo");
        expect(changed.body.references).toEqual([2]);
    });

    test("comentário: mesmo critério, e \\#N nunca conta", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const future = await createComment(created.id, commenter.cookie, "ver #2");
        const escaped = await createComment(created.id, commenter.cookie, "item \\#1");
        const valid = await createComment(created.id, commenter.cookie, "ver #1");
        await createDiscussion(group.id, writer.cookie);

        const list = (await call(`/api/v1/discussions/${created.id}/comments`, { cookie: writer.cookie })).body;
        const referencesOf = (id) => list.find((item) => item.id === id).references;
        expect(referencesOf(future.id)).toEqual([]);
        expect(referencesOf(escaped.id)).toEqual([]);
        expect(referencesOf(valid.id)).toEqual([1]);
    });

    test("@nome escrito antes de a pessoa entrar no grupo não vira menção depois", async () => {
        const { group, writer, outsider } = await createScenario();
        const name = await usernameOf(outsider.user.id);
        const created = await createDiscussion(group.id, writer.cookie, { content_md: `falar com @${name}` });
        await orchestrator.addMember(group.id, outsider.user.id, "commenter");

        const edited = await edit(created.id, writer.cookie, `falar com @${name} amanhã`);
        expect(edited.body.mentions).toEqual([]);
        expect((await inbox(outsider.cookie)).unread).toBe(0);
    });
});

describe("notificações de menção", () => {
    test("avisa quem foi mencionado, uma vez por publicação, e marca como lida", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const [me, other, self] = await Promise.all([commenter, reader, writer].map((person) => usernameOf(person.user.id)));

        const created = await createDiscussion(group.id, writer.cookie, { title: "Aviso", content_md: `oi @${me} e @${self}, \\@${other}` });
        expect((await inbox(writer.cookie)).unread).toBe(0);
        // O Leitor só recebe o aviso de discussão nova: o "\@" dele não é menção.
        expect((await inbox(reader.cookie)).notifications.map((item) => item.type)).toEqual(["new_discussion"]);

        let mine = await inbox(commenter.cookie);
        expect(mine.unread).toBe(1);
        expect(mine.notifications[0]).toMatchObject({
            type: "mention",
            post_id: created.id,
            in_comment: false,
            read_at: null,
            actor: { id: writer.user.id },
            discussion: { id: created.id, title: "Aviso" },
            group: { id: group.id },
        });

        await edit(created.id, writer.cookie, `oi de novo @${me}`);
        expect((await inbox(commenter.cookie)).notifications).toHaveLength(1);

        const path = `/api/v1/notifications/${mine.notifications[0].id}`;
        expect((await call(path, { method: "PATCH", cookie: reader.cookie })).status).toBe(404);
        expect((await call(path, { method: "PATCH", cookie: commenter.cookie })).status).toBe(204);
        expect((await inbox(commenter.cookie)).unread).toBe(0);

        await createComment(created.id, writer.cookie, `e aqui, @${me}`);
        mine = await inbox(commenter.cookie);
        expect(mine.unread).toBe(1);
        expect(mine.notifications.filter((item) => item.in_comment && !item.read_at)).toHaveLength(1);

        expect((await call("/api/v1/notifications", { method: "POST", cookie: commenter.cookie })).status).toBe(204);
        expect((await inbox(commenter.cookie)).unread).toBe(0);
    });

    test("some ao excluir a discussão ou ao sair do grupo; exige sessão", async () => {
        const { group, writer, commenter } = await createScenario();
        const me = await usernameOf(commenter.user.id);
        const created = await createDiscussion(group.id, writer.cookie, { content_md: `@${me}` });
        await createDiscussion(group.id, writer.cookie, { content_md: `@${me}` });
        expect((await inbox(commenter.cookie)).unread).toBe(2);

        await call(`/api/v1/discussions/${created.id}`, { method: "DELETE", cookie: writer.cookie });
        expect((await inbox(commenter.cookie)).unread).toBe(1);

        await database.query({ text: "UPDATE memberships SET left_at = now() WHERE user_id = $1;", values: [commenter.user.id] });
        expect(await inbox(commenter.cookie)).toMatchObject({ unread: 0, notifications: [] });
        expect((await call("/api/v1/notifications")).status).toBe(401);
    });
});
