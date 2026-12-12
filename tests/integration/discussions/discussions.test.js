import database from "infra/database.js";
import { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";
import { archiveGroup, call, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus, trashGroup } from "./helpers.js";

beforeAll(prepareDatabase);

describe("POST /api/v1/groups/[groupId]/discussions", () => {
    test("Escritor cria discussão com número sequencial, autor e permissões", async () => {
        const { group, writer } = await createScenario();

        const first = await call(`/api/v1/groups/${group.id}/discussions`, {
            method: "POST",
            cookie: writer.cookie,
            body: { title: "  Fluxo de aprovação de reembolsos  ", content_md: "```mermaid\nflowchart LR\n  A --> B\n```" },
        });
        expect(first.status).toBe(201);
        expect(first.body).toMatchObject({
            group_id: group.id,
            number: 1,
            title: "Fluxo de aprovação de reembolsos",
            status: "open",
            assignees: [],
            comments_count: 0,
            closed_at: null,
            closed_by: null,
            group: { id: group.id, name: "Financeiro", archived: false },
            viewer_role: "writer",
            author: { id: writer.user.id, name: "Bruno Escritor", deactivated: false, removed: false },
            permissions: {
                can_edit: true,
                can_delete: true,
                can_change_status: true,
                can_assign: true,
                can_comment: true,
                can_moderate_comments: false,
            },
        });
        expect(first.body.content_md).toContain("mermaid");
        expect(first.body.author).not.toHaveProperty("email");

        const second = await createDiscussion(group.id, writer.cookie, { title: "Segunda" });
        expect(second.number).toBe(2);
    });

    test("Administrador também cria; Comentarista e Leitor recebem 403; quem não é membro recebe 404", async () => {
        const { group, admin, commenter, reader, outsider } = await createScenario();
        const path = `/api/v1/groups/${group.id}/discussions`;
        const body = { title: "Assunto", content_md: "" };

        expect((await call(path, { method: "POST", cookie: admin.cookie, body })).status).toBe(201);
        expect((await call(path, { method: "POST", cookie: commenter.cookie, body })).status).toBe(403);
        expect((await call(path, { method: "POST", cookie: reader.cookie, body })).status).toBe(403);
        expect((await call(path, { method: "POST", cookie: outsider.cookie, body })).status).toBe(404);
        expect((await call(path, { method: "POST", body })).status).toBe(401);
    });

    test("valida título, conteúdo e corpo", async () => {
        const { group, writer } = await createScenario();
        const path = `/api/v1/groups/${group.id}/discussions`;

        const empty = await call(path, { method: "POST", cookie: writer.cookie, body: { title: "   " } });
        expect(empty.status).toBe(400);
        expect(empty.body).toMatchObject({ name: "ValidationError", message: "Informe o título da discussão." });

        const longTitle = await call(path, { method: "POST", cookie: writer.cookie, body: { title: "x".repeat(201) } });
        expect(longTitle.status).toBe(400);

        const badContent = await call(path, { method: "POST", cookie: writer.cookie, body: { title: "Ok", content_md: 42 } });
        expect(badContent.status).toBe(400);

        const hugeContent = await call(path, { method: "POST", cookie: writer.cookie, body: { title: "Ok", content_md: "a".repeat(50001) } });
        expect(hugeContent.status).toBe(400);
    });

    test("atribuídos na criação: válidos (Comentarista+) ou 400", async () => {
        const { group, writer, commenter, reader, outsider } = await createScenario();

        const withAssignees = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id, writer.user.id] });
        expect(withAssignees.assignees.map((assignee) => assignee.id).sort()).toEqual([commenter.user.id, writer.user.id].sort());
        expect(withAssignees.assignees.find((assignee) => assignee.id === commenter.user.id)).toMatchObject({ name: "Carla Comentarista" });

        for (const assigneeId of [reader.user.id, outsider.user.id, "nao-e-uuid"]) {
            const response = await call(`/api/v1/groups/${group.id}/discussions`, {
                method: "POST",
                cookie: writer.cookie,
                body: { title: "Com atribuído inválido", assignee_ids: [commenter.user.id, assigneeId] },
            });
            expect(response.status).toBe(400);
            expect(response.body.message).toBe("Há pessoas na lista que não podem ser atribuídas.");
        }
    });

    test("criações simultâneas recebem números distintos e seguidos", async () => {
        const { group, writer } = await createScenario();

        const responses = await Promise.all(
            Array.from({ length: 12 }, (_, index) =>
                call(`/api/v1/groups/${group.id}/discussions`, {
                    method: "POST",
                    cookie: writer.cookie,
                    body: { title: `Discussão paralela ${index}` },
                }),
            ),
        );

        expect(responses.map((response) => response.status)).toEqual(Array(12).fill(201));
        const numbers = responses.map((response) => response.body.number).sort((a, b) => a - b);
        expect(numbers).toEqual(Array.from({ length: 12 }, (_, index) => index + 1));
    });

    test("números são independentes por grupo", async () => {
        const { group, admin, writer } = await createScenario();
        const otherGroup = await orchestrator.createGroup({ ownerId: admin.user.id });
        await orchestrator.addMember(otherGroup.id, writer.user.id, ROLES.WRITER);

        await createDiscussion(group.id, writer.cookie);
        await createDiscussion(group.id, writer.cookie);
        const inOther = await createDiscussion(otherGroup.id, writer.cookie);
        expect(inOther.number).toBe(1);
    });

    test("grupo arquivado recebe 403; grupo na lixeira e id inválido recebem 404", async () => {
        const { group, admin, writer } = await createScenario();
        await archiveGroup(group.id, admin.user.id);

        const archived = await call(`/api/v1/groups/${group.id}/discussions`, { method: "POST", cookie: writer.cookie, body: { title: "x" } });
        expect(archived.status).toBe(403);
        expect(archived.body.message).toBe("Este grupo está arquivado e é somente leitura.");

        const scenario = await createScenario();
        await trashGroup(scenario.group.id, scenario.admin.user.id);
        const trashed = await call(`/api/v1/groups/${scenario.group.id}/discussions`, {
            method: "POST",
            cookie: scenario.writer.cookie,
            body: { title: "x" },
        });
        expect(trashed.status).toBe(404);

        const invalid = await call("/api/v1/groups/nao-e-uuid/discussions", { method: "POST", cookie: writer.cookie, body: { title: "x" } });
        expect(invalid.status).toBe(404);
    });
});

describe("GET /api/v1/discussions/[discussionId]", () => {
    test("permissões calculadas para cada papel", async () => {
        const { group, admin, writer, otherWriter, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });
        const path = `/api/v1/discussions/${created.id}`;

        const expectations = [
            [admin, { can_edit: true, can_delete: true, can_change_status: true, can_assign: true, can_comment: true, can_moderate_comments: true }],
            [
                writer,
                { can_edit: true, can_delete: true, can_change_status: true, can_assign: true, can_comment: true, can_moderate_comments: false },
            ],
            [
                otherWriter,
                { can_edit: false, can_delete: false, can_change_status: false, can_assign: false, can_comment: true, can_moderate_comments: false },
            ],
            [
                commenter,
                { can_edit: false, can_delete: false, can_change_status: true, can_assign: true, can_comment: true, can_moderate_comments: false },
            ],
            [
                reader,
                { can_edit: false, can_delete: false, can_change_status: false, can_assign: false, can_comment: false, can_moderate_comments: false },
            ],
        ];

        for (const [person, permissions] of expectations) {
            const response = await call(path, { cookie: person.cookie });
            expect(response.status).toBe(200);
            expect(response.body.permissions).toEqual(permissions);
        }
    });

    test("quem não é membro, ex-membro, membro suspenso e id inválido recebem 404; sem sessão 401", async () => {
        const { group, writer, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const former = await orchestrator.createAuthenticatedUser();
        const suspended = await orchestrator.createAuthenticatedUser();
        await orchestrator.addMember(group.id, former.user.id, ROLES.WRITER, { left: true });
        await orchestrator.addMember(group.id, suspended.user.id, ROLES.WRITER, { suspended: true });

        for (const person of [outsider, former, suspended]) {
            const response = await call(`/api/v1/discussions/${created.id}`, { cookie: person.cookie });
            expect(response.status).toBe(404);
            expect(response.body.message).toBe("Discussão não encontrada.");
        }
        expect((await call("/api/v1/discussions/nao-e-uuid", { cookie: writer.cookie })).status).toBe(404);
        expect((await call(`/api/v1/discussions/${created.id}`)).status).toBe(401);
    });

    test("autor com conta desativada ou anonimizada continua aparecendo", async () => {
        const { group, writer, otherWriter } = await createScenario();
        const byWriter = await createDiscussion(group.id, writer.cookie);
        const byOther = await createDiscussion(group.id, otherWriter.cookie);

        await database.query({ text: "UPDATE users SET deleted_at = now() WHERE id = $1;", values: [writer.user.id] });
        await database.query({
            text: "UPDATE users SET deleted_at = now(), anonymized_at = now(), email = NULL, username = NULL, password_hash = NULL WHERE id = $1;",
            values: [otherWriter.user.id],
        });

        const adminCookie = await adminCookieFor(group.id);
        const deactivated = await call(`/api/v1/discussions/${byWriter.id}`, { cookie: adminCookie });
        expect(deactivated.body.author).toMatchObject({ id: writer.user.id, name: "Bruno Escritor", deactivated: true, removed: false });

        const removed = await call(`/api/v1/discussions/${byOther.id}`, { cookie: adminCookie });
        expect(removed.body.author).toEqual({ id: otherWriter.user.id, username: null, name: "Usuário removido", deactivated: true, removed: true });
    });
});

async function adminCookieFor(groupId) {
    const admin = await orchestrator.createAuthenticatedUser();
    await orchestrator.addMember(groupId, admin.user.id, ROLES.ADMIN);
    return admin.cookie;
}

describe("PATCH /api/v1/discussions/[discussionId]", () => {
    test("autor (Escritor) e Administrador editam; os demais recebem 403", async () => {
        const { group, admin, writer, otherWriter, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}`;

        const byAuthor = await call(path, { method: "PATCH", cookie: writer.cookie, body: { title: "Título novo" } });
        expect(byAuthor.status).toBe(200);
        expect(byAuthor.body).toMatchObject({ title: "Título novo", content_md: created.content_md });

        const byAdmin = await call(path, { method: "PATCH", cookie: admin.cookie, body: { content_md: "Conteúdo revisado" } });
        expect(byAdmin.status).toBe(200);
        expect(byAdmin.body).toMatchObject({ title: "Título novo", content_md: "Conteúdo revisado" });
        expect(byAdmin.body.updated_at).not.toBe(created.updated_at);

        for (const person of [otherWriter, commenter, reader]) {
            expect((await call(path, { method: "PATCH", cookie: person.cookie, body: { title: "x" } })).status).toBe(403);
        }
    });

    test("autor rebaixado para Comentarista não edita mais", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await orchestrator.addMember(group.id, writer.user.id, ROLES.COMMENTER);

        const response = await call(`/api/v1/discussions/${created.id}`, { method: "PATCH", cookie: writer.cookie, body: { title: "x" } });
        expect(response.status).toBe(403);
    });

    test("corpo vazio e título inválido recebem 400", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}`;

        expect((await call(path, { method: "PATCH", cookie: writer.cookie, body: {} })).status).toBe(400);
        expect((await call(path, { method: "PATCH", cookie: writer.cookie, body: { title: "" } })).status).toBe(400);
    });

    test("discussão fechada é somente leitura, até para o Administrador", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await setDiscussionStatus(created.id, writer.cookie, "closed");

        for (const person of [writer, admin]) {
            const response = await call(`/api/v1/discussions/${created.id}`, { method: "PATCH", cookie: person.cookie, body: { title: "x" } });
            expect(response.status).toBe(403);
            expect(response.body.message).toBe("Esta discussão está fechada e é somente leitura.");
        }
    });
});

describe("DELETE /api/v1/discussions/[discussionId]", () => {
    test("autor exclui a própria; depois ela some (404) e sai da lista", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const response = await call(`/api/v1/discussions/${created.id}`, { method: "DELETE", cookie: writer.cookie });
        expect(response.status).toBe(204);

        expect((await call(`/api/v1/discussions/${created.id}`, { cookie: writer.cookie })).status).toBe(404);
        const list = await call(`/api/v1/groups/${group.id}/discussions`, { cookie: writer.cookie });
        expect(list.body.discussions).toHaveLength(0);
    });

    test("Administrador exclui a de outro; outro Escritor, Comentarista e Leitor recebem 403", async () => {
        const { group, admin, writer, otherWriter, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}`;

        for (const person of [otherWriter, commenter, reader]) {
            expect((await call(path, { method: "DELETE", cookie: person.cookie })).status).toBe(403);
        }
        expect((await call(path, { method: "DELETE", cookie: admin.cookie })).status).toBe(204);
        expect((await call(path, { method: "DELETE", cookie: admin.cookie })).status).toBe(404);
    });

    test("o número de uma discussão excluída não é reaproveitado", async () => {
        const { group, writer } = await createScenario();
        const first = await createDiscussion(group.id, writer.cookie);
        await call(`/api/v1/discussions/${first.id}`, { method: "DELETE", cookie: writer.cookie });

        const next = await createDiscussion(group.id, writer.cookie);
        expect(next.number).toBe(2);
    });
});

describe("Grupo arquivado e grupo na lixeira", () => {
    test("arquivado: leitura funciona, permissões todas falsas e escritas recebem 403", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await archiveGroup(group.id, admin.user.id);

        const detail = await call(`/api/v1/discussions/${created.id}`, { cookie: admin.cookie });
        expect(detail.status).toBe(200);
        expect(detail.body.group.archived).toBe(true);
        expect(Object.values(detail.body.permissions).every((value) => value === false)).toBe(true);

        const list = await call(`/api/v1/groups/${group.id}/discussions`, { cookie: writer.cookie });
        expect(list.status).toBe(200);
        expect(list.body.permissions.can_create).toBe(false);

        const path = `/api/v1/discussions/${created.id}`;
        expect((await call(path, { method: "PATCH", cookie: admin.cookie, body: { title: "x" } })).status).toBe(403);
        expect((await call(path, { method: "DELETE", cookie: admin.cookie })).status).toBe(403);
        expect((await setDiscussionStatus(created.id, admin.cookie, "closed")).status).toBe(403);
    });

    test("na lixeira: tudo responde 404", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await trashGroup(group.id, admin.user.id);

        expect((await call(`/api/v1/discussions/${created.id}`, { cookie: admin.cookie })).status).toBe(404);
        expect((await call(`/api/v1/groups/${group.id}/discussions`, { cookie: admin.cookie })).status).toBe(404);
        expect((await call(`/api/v1/discussions/${created.id}/comments`, { cookie: admin.cookie })).status).toBe(404);
        expect((await setDiscussionStatus(created.id, admin.cookie, "closed")).status).toBe(404);
    });
});
