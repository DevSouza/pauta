import { archiveGroup, call, createComment, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

function listComments(discussionId, cookie) {
    return call(`/api/v1/discussions/${discussionId}/comments`, { cookie });
}

describe("POST /api/v1/discussions/[discussionId]/comments", () => {
    test("Comentarista comenta em Markdown; contador e lista refletem", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const response = await call(`/api/v1/discussions/${created.id}/comments`, {
            method: "POST",
            cookie: commenter.cookie,
            body: { content_md: "Acima de **R$ 500** precisa de segunda aprovação?\n\n```mermaid\nflowchart LR\n A-->B\n```" },
        });
        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({
            discussion_id: created.id,
            author: { id: commenter.user.id, name: "Carla Comentarista" },
            edited: false,
            permissions: { can_edit: true, can_delete: true },
        });

        const listed = await listComments(created.id, reader.cookie);
        expect(listed.status).toBe(200);
        expect(listed.body).toHaveLength(1);
        expect(listed.body[0].permissions).toEqual({ can_edit: false, can_delete: false, can_reply: false });

        const detail = await call(`/api/v1/discussions/${created.id}`, { cookie: reader.cookie });
        expect(detail.body.comments_count).toBe(1);
    });

    test("Leitor recebe 403, quem não é membro 404, sem sessão 401", async () => {
        const { group, writer, reader, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}/comments`;
        const body = { content_md: "Oi" };

        expect((await call(path, { method: "POST", cookie: reader.cookie, body })).status).toBe(403);
        expect((await call(path, { method: "POST", cookie: outsider.cookie, body })).status).toBe(404);
        expect((await call(path, { method: "POST", body })).status).toBe(401);
        expect((await listComments(created.id, outsider.cookie)).status).toBe(404);
    });

    test("comentário vazio ou grande demais recebe 400", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const path = `/api/v1/discussions/${created.id}/comments`;

        expect((await call(path, { method: "POST", cookie: commenter.cookie, body: { content_md: "   " } })).status).toBe(400);
        expect((await call(path, { method: "POST", cookie: commenter.cookie, body: {} })).status).toBe(400);
        expect((await call(path, { method: "POST", cookie: commenter.cookie, body: { content_md: "a".repeat(20001) } })).status).toBe(400);
    });

    test("grupo arquivado: comentários continuam visíveis, mas não dá para comentar", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await createComment(created.id, commenter.cookie);
        await archiveGroup(group.id, admin.user.id);

        const listed = await listComments(created.id, commenter.cookie);
        expect(listed.status).toBe(200);
        expect(listed.body[0].permissions).toEqual({ can_edit: false, can_delete: false, can_reply: false });

        const response = await call(`/api/v1/discussions/${created.id}/comments`, {
            method: "POST",
            cookie: commenter.cookie,
            body: { content_md: "Ainda dá?" },
        });
        expect(response.status).toBe(403);
    });
});

describe("PATCH/DELETE /api/v1/comments/[commentId]", () => {
    test("autor edita o próprio comentário (marca como editado); outros recebem 403", async () => {
        const { group, admin, writer, commenter, otherCommenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie);
        const path = `/api/v1/comments/${comment.id}`;

        const edited = await call(path, { method: "PATCH", cookie: commenter.cookie, body: { content_md: "Texto corrigido" } });
        expect(edited.status).toBe(200);
        expect(edited.body).toMatchObject({ content_md: "Texto corrigido", edited: true });

        for (const person of [otherCommenter, admin, writer]) {
            expect((await call(path, { method: "PATCH", cookie: person.cookie, body: { content_md: "x" } })).status).toBe(403);
        }
        expect((await call(path, { method: "PATCH", cookie: commenter.cookie, body: { content_md: "" } })).status).toBe(400);
    });

    test("autor exclui o próprio; Administrador modera os de outros; os demais recebem 403", async () => {
        const { group, admin, writer, commenter, otherCommenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const own = await createComment(created.id, commenter.cookie, "Meu comentário");
        const other = await createComment(created.id, otherCommenter.cookie, "Comentário do Caio");

        expect((await call(`/api/v1/comments/${other.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(403);
        expect((await call(`/api/v1/comments/${other.id}`, { method: "DELETE", cookie: writer.cookie })).status).toBe(403);

        expect((await call(`/api/v1/comments/${own.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(204);
        expect((await call(`/api/v1/comments/${other.id}`, { method: "DELETE", cookie: admin.cookie })).status).toBe(204);

        const listed = await listComments(created.id, writer.cookie);
        expect(listed.body).toHaveLength(0);
        expect((await call(`/api/v1/comments/${own.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(404);
    });

    test("discussão fechada: autor não edita nem exclui; Administrador ainda pode moderar", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const first = await createComment(created.id, commenter.cookie);
        const second = await createComment(created.id, commenter.cookie);
        await setDiscussionStatus(created.id, writer.cookie, "closed");

        expect((await call(`/api/v1/comments/${first.id}`, { method: "PATCH", cookie: commenter.cookie, body: { content_md: "x" } })).status).toBe(
            403,
        );
        expect((await call(`/api/v1/comments/${first.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(403);

        const listed = await listComments(created.id, admin.cookie);
        expect(listed.body.find((item) => item.id === second.id).permissions).toEqual({ can_edit: false, can_delete: true, can_reply: false });
        expect((await call(`/api/v1/comments/${second.id}`, { method: "DELETE", cookie: admin.cookie })).status).toBe(204);
    });

    test("grupo arquivado bloqueia até a moderação; id inválido recebe 404", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie);
        await archiveGroup(group.id, admin.user.id);

        expect((await call(`/api/v1/comments/${comment.id}`, { method: "DELETE", cookie: admin.cookie })).status).toBe(403);
        expect((await call("/api/v1/comments/nao-e-uuid", { method: "DELETE", cookie: admin.cookie })).status).toBe(404);
    });

    test("comentário de discussão excluída deixa de existir para a API", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie);
        await call(`/api/v1/discussions/${created.id}`, { method: "DELETE", cookie: writer.cookie });

        expect((await call(`/api/v1/comments/${comment.id}`, { method: "PATCH", cookie: commenter.cookie, body: { content_md: "x" } })).status).toBe(
            404,
        );
        expect((await listComments(created.id, commenter.cookie)).status).toBe(404);
    });
});
