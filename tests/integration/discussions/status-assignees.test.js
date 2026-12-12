import { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase, setAssignees, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

const ids = (response) => response.body.assignees.map((assignee) => assignee.id);

describe("PATCH /api/v1/discussions/[discussionId]/status", () => {
    test("autor fecha (registra quem e quando) e reabre (limpa)", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const closed = await setDiscussionStatus(created.id, writer.cookie, "closed");
        expect(closed.status).toBe(200);
        expect(closed.body).toMatchObject({ status: "closed", closed_by: { id: writer.user.id } });
        expect(closed.body.closed_at).toEqual(expect.any(String));
        expect(closed.body.permissions).toMatchObject({ can_edit: false, can_assign: false, can_comment: false, can_change_status: true });

        const reopened = await setDiscussionStatus(created.id, writer.cookie, "open");
        expect(reopened.status).toBe(200);
        expect(reopened.body).toMatchObject({ status: "open", closed_at: null, closed_by: null });
    });

    test("qualquer pessoa atribuída (Comentarista+) e o Administrador podem; outro Escritor, outro Comentarista e Leitor não", async () => {
        const { group, admin, writer, otherWriter, commenter, otherCommenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id, otherWriter.user.id] });

        for (const person of [otherCommenter, reader]) {
            const response = await setDiscussionStatus(created.id, person.cookie, "closed");
            expect(response.status).toBe(403);
        }

        expect((await setDiscussionStatus(created.id, commenter.cookie, "closed")).status).toBe(200);
        expect((await setDiscussionStatus(created.id, otherWriter.cookie, "open")).status).toBe(200);
        expect((await setDiscussionStatus(created.id, admin.cookie, "closed")).status).toBe(200);
    });

    test("status inválido recebe 400; repetir o mesmo status não muda nada", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        expect((await setDiscussionStatus(created.id, writer.cookie, "resolved")).status).toBe(400);
        expect((await call(`/api/v1/discussions/${created.id}/status`, { method: "PATCH", cookie: writer.cookie, body: {} })).status).toBe(400);

        const same = await setDiscussionStatus(created.id, writer.cookie, "open");
        expect(same.status).toBe(200);
        expect(same.body.status).toBe("open");
    });

    test("fechada: sem comentários, sem edição e sem mudar atribuições; reabrir libera de novo", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await setDiscussionStatus(created.id, writer.cookie, "closed");

        const comment = await call(`/api/v1/discussions/${created.id}/comments`, {
            method: "POST",
            cookie: commenter.cookie,
            body: { content_md: "Tarde demais?" },
        });
        expect(comment.status).toBe(403);
        expect(comment.body.message).toBe("Esta discussão está fechada e não aceita comentários.");

        expect((await setAssignees(created.id, writer.cookie, [commenter.user.id])).status).toBe(403);
        expect((await call(`/api/v1/discussions/${created.id}`, { method: "PATCH", cookie: writer.cookie, body: { title: "x" } })).status).toBe(403);

        await setDiscussionStatus(created.id, writer.cookie, "open");
        await expect(createComment(created.id, commenter.cookie)).resolves.toMatchObject({ content_md: "Concordo com a proposta." });
    });
});

describe("PUT /api/v1/discussions/[discussionId]/assignees", () => {
    test("autor atribui várias pessoas, troca a lista e remove todos", async () => {
        const { group, writer, commenter, otherCommenter, otherWriter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        expect(created.assignees).toEqual([]);

        const assigned = await setAssignees(created.id, writer.cookie, [commenter.user.id, otherWriter.user.id]);
        expect(assigned.status).toBe(200);
        expect(ids(assigned).sort()).toEqual([commenter.user.id, otherWriter.user.id].sort());
        expect(assigned.body.assignees.find((assignee) => assignee.id === commenter.user.id)).toMatchObject({ name: "Carla Comentarista" });

        // A lista enviada substitui a anterior: sai a Bia, entra o Caio, a Carla continua.
        const changed = await setAssignees(created.id, writer.cookie, [commenter.user.id, otherCommenter.user.id]);
        expect(ids(changed).sort()).toEqual([commenter.user.id, otherCommenter.user.id].sort());

        const removed = await setAssignees(created.id, writer.cookie, []);
        expect(removed.status).toBe(200);
        expect(removed.body.assignees).toEqual([]);
    });

    test("ids repetidos contam uma vez; quem continua mantém a ordem original", async () => {
        const { group, writer, commenter, otherCommenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });

        const response = await setAssignees(created.id, writer.cookie, [otherCommenter.user.id, commenter.user.id, otherCommenter.user.id]);
        expect(response.status).toBe(200);
        expect(ids(response)).toEqual([commenter.user.id, otherCommenter.user.id]);
    });

    test("quem está atribuído pode mudar a lista; outro Comentarista e Leitor não; quem sai da lista perde a permissão", async () => {
        const { group, writer, commenter, otherCommenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });

        expect((await setAssignees(created.id, otherCommenter.cookie, [otherCommenter.user.id])).status).toBe(403);
        expect((await setAssignees(created.id, reader.cookie, [commenter.user.id])).status).toBe(403);

        const handedOver = await setAssignees(created.id, commenter.cookie, [otherCommenter.user.id]);
        expect(handedOver.status).toBe(200);
        expect(ids(handedOver)).toEqual([otherCommenter.user.id]);

        expect((await setAssignees(created.id, commenter.cookie, [commenter.user.id])).status).toBe(403);
    });

    test("só membros ativos, com conta ativa e papel Comentarista ou acima; um inválido recusa a lista inteira", async () => {
        const { group, admin, writer, commenter, reader, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const suspended = await orchestrator.createUser();
        const former = await orchestrator.createUser();
        const deactivated = await orchestrator.createUser({ deleted: true });
        await orchestrator.addMember(group.id, suspended.id, ROLES.WRITER, { suspended: true });
        await orchestrator.addMember(group.id, former.id, ROLES.WRITER, { left: true });
        await orchestrator.addMember(group.id, deactivated.id, ROLES.WRITER);

        for (const candidateId of [reader.user.id, outsider.user.id, suspended.id, former.id, deactivated.id, "nao-e-uuid"]) {
            const response = await setAssignees(created.id, admin.cookie, [commenter.user.id, candidateId]);
            expect(response.status).toBe(400);
            expect(response.body.message).toBe("Há pessoas na lista que não podem ser atribuídas.");
        }

        expect((await call(`/api/v1/discussions/${created.id}`, { cookie: admin.cookie })).body.assignees).toEqual([]);
        expect((await setAssignees(created.id, admin.cookie, [admin.user.id, commenter.user.id])).status).toBe(200);
    });

    test("no máximo 10 pessoas atribuídas", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const members = [];
        for (let index = 0; index < 11; index++) {
            const member = await orchestrator.createUser();
            await orchestrator.addMember(group.id, member.id, ROLES.COMMENTER);
            members.push(member.id);
        }

        const tooMany = await setAssignees(created.id, admin.cookie, members);
        expect(tooMany.status).toBe(400);
        expect(tooMany.body.message).toBe("Uma discussão pode ter no máximo 10 pessoas atribuídas.");

        const ten = await setAssignees(created.id, admin.cookie, members.slice(0, 10));
        expect(ten.status).toBe(200);
        expect(ten.body.assignees).toHaveLength(10);
    });

    test("corpo sem assignee_ids ou com tipo errado recebe 400", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}/assignees`;

        for (const body of [{}, { assignee_ids: commenter.user.id }, { assignee_ids: [123] }, { assignee_ids: null }]) {
            expect((await call(path, { method: "PUT", cookie: writer.cookie, body })).status).toBe(400);
        }
    });

    test("GET /groups/[groupId]/discussions/assignees lista só quem pode ser atribuído", async () => {
        const { group, admin, writer, otherWriter, commenter, otherCommenter, reader, outsider } = await createScenario();
        const suspended = await orchestrator.createUser();
        await orchestrator.addMember(group.id, suspended.id, ROLES.WRITER, { suspended: true });

        const response = await call(`/api/v1/groups/${group.id}/discussions/assignees`, { cookie: reader.cookie });
        expect(response.status).toBe(200);
        const listed = response.body.map((entry) => entry.user.id).sort();
        expect(listed).toEqual([admin.user.id, writer.user.id, otherWriter.user.id, commenter.user.id, otherCommenter.user.id].sort());
        expect(response.body.find((entry) => entry.user.id === commenter.user.id)).toMatchObject({
            role: "commenter",
            user: { name: "Carla Comentarista" },
        });

        expect((await call(`/api/v1/groups/${group.id}/discussions/assignees`, { cookie: outsider.cookie })).status).toBe(404);
    });
});
