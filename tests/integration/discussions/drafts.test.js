import database from "infra/database.js";
import { call, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

const get = (id, cookie) => call(`/api/v1/discussions/${id}`, { cookie });
const publish = (id, cookie) => call(`/api/v1/discussions/${id}/publish`, { method: "POST", cookie });
const list = (groupId, cookie, query = "") => call(`/api/v1/groups/${groupId}/discussions${query}`, { cookie });

describe("rascunho", () => {
    test("só o autor vê; não aceita comentário, fechamento nem citação", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const draft = await createDiscussion(group.id, writer.cookie, { draft: true });
        expect(draft).toMatchObject({ status: "draft", permissions: { can_publish: true, can_comment: false } });

        for (const person of [admin, commenter]) {
            expect((await get(draft.id, person.cookie)).status).toBe(404);
            expect((await call(`/api/v1/posts/${draft.id}/revisions`, { cookie: person.cookie })).status).toBe(404);
            expect((await list(group.id, person.cookie)).body.discussions).toEqual([]);
            expect((await list(group.id, person.cookie, "?status=draft")).body.discussions).toEqual([]);
            expect((await publish(draft.id, person.cookie)).status).toBe(404);
        }
        expect((await list(group.id, writer.cookie, "?status=draft")).body.discussions.map((item) => item.id)).toEqual([draft.id]);
        expect((await list(group.id, writer.cookie, "?status=open")).body.discussions).toEqual([]);

        const comment = await call(`/api/v1/discussions/${draft.id}/comments`, {
            method: "POST",
            cookie: writer.cookie,
            body: { content_md: "oi" },
        });
        expect(comment.status).toBe(403);
        expect((await setDiscussionStatus(draft.id, writer.cookie, "closed")).status).toBe(400);

        const references = await call(`/api/v1/groups/${group.id}/references`, { cookie: writer.cookie });
        expect(references.body.discussions).toEqual([]);
        const citing = await createDiscussion(group.id, writer.cookie, { content_md: `ver #${draft.number}` });
        expect(citing.references).toEqual([]);
    });

    test("publicar torna visível, avisa as menções só então e começa o histórico do zero", async () => {
        const { group, writer, commenter } = await createScenario();
        const me = (await database.query({ text: "SELECT username FROM users WHERE id = $1;", values: [commenter.user.id] })).rows[0].username;
        const inbox = async () => (await call("/api/v1/notifications", { cookie: commenter.cookie })).body.unread;

        const draft = await createDiscussion(group.id, writer.cookie, { draft: true, content_md: `oi @${me}` });
        const edited = await call(`/api/v1/discussions/${draft.id}`, {
            method: "PATCH",
            cookie: writer.cookie,
            body: { content_md: `olá @${me}` },
        });
        expect(edited.body).toMatchObject({ status: "draft", edited: false });
        expect(await inbox()).toBe(0);

        const published = await publish(draft.id, writer.cookie);
        expect(published.status).toBe(200);
        expect(published.body).toMatchObject({ status: "open", edited: false, revisions_count: 1 });
        expect(await inbox()).toBe(1);
        expect((await get(draft.id, commenter.cookie)).status).toBe(200);
        expect((await publish(draft.id, writer.cookie)).status).toBe(400);
    });
});
