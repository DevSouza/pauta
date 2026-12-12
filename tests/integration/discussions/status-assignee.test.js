import { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase, setAssignee, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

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

    test("responsável Comentarista e Administrador podem; outro Escritor, outro Comentarista e Leitor não", async () => {
        const { group, admin, writer, otherWriter, commenter, otherCommenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_id: commenter.user.id });

        for (const person of [otherWriter, otherCommenter, reader]) {
            const response = await setDiscussionStatus(created.id, person.cookie, "closed");
            expect(response.status).toBe(403);
        }

        expect((await setDiscussionStatus(created.id, commenter.cookie, "closed")).status).toBe(200);
        expect((await setDiscussionStatus(created.id, admin.cookie, "open")).status).toBe(200);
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

    test("fechada: sem comentários, sem edição e sem troca de responsável; reabrir libera de novo", async () => {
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

        expect((await setAssignee(created.id, writer.cookie, commenter.user.id)).status).toBe(403);
        expect((await call(`/api/v1/discussions/${created.id}`, { method: "PATCH", cookie: writer.cookie, body: { title: "x" } })).status).toBe(403);

        await setDiscussionStatus(created.id, writer.cookie, "open");
        await expect(createComment(created.id, commenter.cookie)).resolves.toMatchObject({ content_md: "Concordo com a proposta." });
    });
});

describe("PATCH /api/v1/discussions/[discussionId]/assignee", () => {
    test("autor define, troca e remove o responsável", async () => {
        const { group, writer, commenter, otherWriter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const assigned = await setAssignee(created.id, writer.cookie, commenter.user.id);
        expect(assigned.status).toBe(200);
        expect(assigned.body.assignee).toMatchObject({ id: commenter.user.id });

        const changed = await setAssignee(created.id, writer.cookie, otherWriter.user.id);
        expect(changed.body.assignee).toMatchObject({ id: otherWriter.user.id });

        const removed = await setAssignee(created.id, writer.cookie, null);
        expect(removed.status).toBe(200);
        expect(removed.body.assignee).toBeNull();
    });

    test("responsável atual pode passar para outra pessoa; outro Comentarista e Leitor não", async () => {
        const { group, writer, commenter, otherCommenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_id: commenter.user.id });

        expect((await setAssignee(created.id, otherCommenter.cookie, otherCommenter.user.id)).status).toBe(403);
        expect((await setAssignee(created.id, reader.cookie, commenter.user.id)).status).toBe(403);

        const handedOver = await setAssignee(created.id, commenter.cookie, otherCommenter.user.id);
        expect(handedOver.status).toBe(200);
        expect(handedOver.body.assignee.id).toBe(otherCommenter.user.id);

        // Quem deixou de ser responsável perde a permissão.
        expect((await setAssignee(created.id, commenter.cookie, commenter.user.id)).status).toBe(403);
    });

    test("responsável precisa ser membro ativo, com conta ativa e papel Comentarista ou acima", async () => {
        const { group, admin, writer, reader, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const suspended = await orchestrator.createUser();
        const former = await orchestrator.createUser();
        const deactivated = await orchestrator.createUser({ deleted: true });
        await orchestrator.addMember(group.id, suspended.id, ROLES.WRITER, { suspended: true });
        await orchestrator.addMember(group.id, former.id, ROLES.WRITER, { left: true });
        await orchestrator.addMember(group.id, deactivated.id, ROLES.WRITER);

        for (const candidateId of [reader.user.id, outsider.user.id, suspended.id, former.id, deactivated.id, "nao-e-uuid"]) {
            const response = await setAssignee(created.id, admin.cookie, candidateId);
            expect(response.status).toBe(400);
            expect(response.body.message).toBe("Responsável inválido.");
        }

        expect((await setAssignee(created.id, admin.cookie, admin.user.id)).status).toBe(200);
    });

    test("corpo sem assignee_id ou com tipo errado recebe 400", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}/assignee`;

        expect((await call(path, { method: "PATCH", cookie: writer.cookie, body: {} })).status).toBe(400);
        expect((await call(path, { method: "PATCH", cookie: writer.cookie, body: { assignee_id: 123 } })).status).toBe(400);
    });

    test("GET /groups/[groupId]/discussions/assignees lista só quem pode ser responsável", async () => {
        const { group, admin, writer, otherWriter, commenter, otherCommenter, reader, outsider } = await createScenario();
        const suspended = await orchestrator.createUser();
        await orchestrator.addMember(group.id, suspended.id, ROLES.WRITER, { suspended: true });

        const response = await call(`/api/v1/groups/${group.id}/discussions/assignees`, { cookie: reader.cookie });
        expect(response.status).toBe(200);
        const ids = response.body.map((entry) => entry.user.id).sort();
        expect(ids).toEqual([admin.user.id, writer.user.id, otherWriter.user.id, commenter.user.id, otherCommenter.user.id].sort());
        expect(response.body.find((entry) => entry.user.id === commenter.user.id)).toMatchObject({
            role: "commenter",
            user: { name: "Carla Comentarista" },
        });

        expect((await call(`/api/v1/groups/${group.id}/discussions/assignees`, { cookie: outsider.cookie })).status).toBe(404);
    });
});
