import database from "infra/database.js";
import { call, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

function getDiscussion(discussionId, cookie) {
    return call(`/api/v1/discussions/${discussionId}`, { cookie });
}

describe("histórico de abertura e fechamento", () => {
    test("discussão nova começa sem eventos", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        expect(created.events).toEqual([]);
        expect((await getDiscussion(created.id, writer.cookie)).body.events).toEqual([]);
    });

    test("fechar e reabrir registram quem fez e quando, em ordem", async () => {
        const { group, admin, writer, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const closed = await setDiscussionStatus(created.id, writer.cookie, "closed");
        expect(closed.status).toBe(200);
        expect(closed.body.events).toHaveLength(1);
        expect(closed.body.events[0]).toMatchObject({ type: "closed", actor: { id: writer.user.id, name: "Bruno Escritor" } });

        await setDiscussionStatus(created.id, admin.cookie, "open");
        await setDiscussionStatus(created.id, admin.cookie, "closed");

        // Qualquer membro vê o histórico, inclusive o Leitor.
        const { body } = await getDiscussion(created.id, reader.cookie);
        expect(body.events.map((event) => [event.type, event.actor.id])).toEqual([
            ["closed", writer.user.id],
            ["reopened", admin.user.id],
            ["closed", admin.user.id],
        ]);
        const times = body.events.map((event) => new Date(event.created_at).getTime());
        expect([...times].sort((a, b) => a - b)).toEqual(times);
        expect(body.events.every((event) => event.id && event.created_at)).toBe(true);
    });

    test("pedir o status que a discussão já tem não gera evento", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        await setDiscussionStatus(created.id, writer.cookie, "open");
        await setDiscussionStatus(created.id, writer.cookie, "closed");
        await setDiscussionStatus(created.id, writer.cookie, "closed");

        const { body } = await getDiscussion(created.id, writer.cookie);
        expect(body.events.map((event) => event.type)).toEqual(["closed"]);
    });

    test("tentativa sem permissão não muda o status nem gera evento", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        expect((await setDiscussionStatus(created.id, commenter.cookie, "closed")).status).toBe(403);
        expect((await getDiscussion(created.id, writer.cookie)).body.events).toEqual([]);
    });

    test("fechamentos simultâneos geram um evento só", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const results = await Promise.all([
            setDiscussionStatus(created.id, writer.cookie, "closed"),
            setDiscussionStatus(created.id, admin.cookie, "closed"),
            setDiscussionStatus(created.id, writer.cookie, "closed"),
        ]);
        expect(results.every((result) => result.status === 200)).toBe(true);

        const count = await database.query({ text: "SELECT count(*)::int AS n FROM post_events WHERE post_id = $1;", values: [created.id] });
        expect(count.rows[0].n).toBe(1);
    });

    test("autor do evento com conta desativada continua aparecendo no histórico", async () => {
        const { group, writer, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await setDiscussionStatus(created.id, writer.cookie, "closed");

        await database.query({ text: "UPDATE users SET deleted_at = now() WHERE id = $1;", values: [writer.user.id] });

        const { body } = await getDiscussion(created.id, reader.cookie);
        expect(body.events[0]).toMatchObject({ type: "closed", actor: { id: writer.user.id, deactivated: true } });
    });
});
