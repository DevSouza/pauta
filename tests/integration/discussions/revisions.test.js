import database from "infra/database.js";
import { archiveGroup, call, createComment, createDiscussion, createScenario, prepareDatabase } from "./helpers.js";

beforeAll(prepareDatabase);

function editDiscussion(discussionId, cookie, body) {
    return call(`/api/v1/discussions/${discussionId}`, { method: "PATCH", cookie, body });
}

function editComment(commentId, cookie, content) {
    return call(`/api/v1/comments/${commentId}`, { method: "PATCH", cookie, body: { content_md: content } });
}

function revisions(postId, cookie) {
    return call(`/api/v1/posts/${postId}/revisions`, { cookie });
}

describe("versões da discussão", () => {
    test("nasce com a versão original e sem marca de editada", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { title: "Original", content_md: "Texto original" });
        expect(created).toMatchObject({ edited: false, edited_at: null, revisions_count: 1 });

        const { status, body } = await revisions(created.id, writer.cookie);
        expect(status).toBe(200);
        expect(body).toHaveLength(1);
        expect(body[0]).toMatchObject({ title: "Original", content_md: "Texto original", original: true, editor: { id: writer.user.id } });
    });

    test("cada edição guarda uma versão completa, da mais recente para a original, com quem editou", async () => {
        const { group, admin, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { title: "Título 1", content_md: "Texto 1" });

        await editDiscussion(created.id, writer.cookie, { content_md: "Texto 2" });
        const edited = await editDiscussion(created.id, admin.cookie, { title: "Título 2" });
        expect(edited.status).toBe(200);
        expect(edited.body).toMatchObject({ edited: true, revisions_count: 3 });
        expect(edited.body.edited_at).toEqual(expect.any(String));

        const { body } = await revisions(created.id, writer.cookie);
        expect(body.map((version) => [version.title, version.content_md, version.editor.id, version.original])).toEqual([
            ["Título 2", "Texto 2", admin.user.id, false],
            ["Título 1", "Texto 2", writer.user.id, false],
            ["Título 1", "Texto 1", writer.user.id, true],
        ]);
    });

    test("salvar sem mudar nada não cria versão nem marca como editada", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { title: "Igual", content_md: "Mesmo texto" });

        const response = await editDiscussion(created.id, writer.cookie, { title: "Igual", content_md: "Mesmo texto" });
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ edited: false, revisions_count: 1 });
    });

    test("comentar, fechar e atribuir não marcam a discussão como editada", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await createComment(created.id, commenter.cookie);
        await call(`/api/v1/discussions/${created.id}/status`, { method: "PATCH", cookie: writer.cookie, body: { status: "closed" } });

        const { body } = await call(`/api/v1/discussions/${created.id}`, { cookie: writer.cookie });
        expect(body).toMatchObject({ edited: false, revisions_count: 1 });
    });
});

describe("versões do comentário", () => {
    test("comentário editado guarda as versões e o JSON marca edited", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie, "Primeira versão");
        expect(comment).toMatchObject({ edited: false, revisions_count: 1 });

        const edited = await editComment(comment.id, commenter.cookie, "Segunda versão");
        expect(edited.body).toMatchObject({ edited: true, revisions_count: 2 });

        const unchanged = await editComment(comment.id, commenter.cookie, "Segunda versão");
        expect(unchanged.body.revisions_count).toBe(2);

        const { body } = await revisions(comment.id, writer.cookie);
        expect(body.map((version) => version.content_md)).toEqual(["Segunda versão", "Primeira versão"]);
        expect(body[0]).not.toHaveProperty("title");
    });
});

describe("GET /api/v1/posts/[postId]/revisions: acesso", () => {
    test("qualquer membro lê, inclusive com o grupo arquivado; quem é de fora, sem sessão ou id inválido não", async () => {
        const { group, admin, writer, reader, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await archiveGroup(group.id, admin.user.id);

        expect((await revisions(created.id, reader.cookie)).status).toBe(200);
        expect((await revisions(created.id, outsider.cookie)).status).toBe(404);
        expect((await revisions(created.id, undefined)).status).toBe(401);
        expect((await revisions("nao-e-uuid", reader.cookie)).status).toBe(404);
    });

    test("post excluído, ou comentário de discussão excluída, recebe 404", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie);
        const removed = await createComment(created.id, commenter.cookie, "Vou apagar");

        await call(`/api/v1/comments/${removed.id}`, { method: "DELETE", cookie: commenter.cookie });
        expect((await revisions(removed.id, writer.cookie)).status).toBe(404);

        await call(`/api/v1/discussions/${created.id}`, { method: "DELETE", cookie: writer.cookie });
        expect((await revisions(created.id, writer.cookie)).status).toBe(404);
        expect((await revisions(comment.id, writer.cookie)).status).toBe(404);
    });

    test("versões somem junto com o post quando o grupo é apagado de vez", async () => {
        const { group, writer } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await database.query({ text: "DELETE FROM groups WHERE id = $1;", values: [group.id] });

        const result = await database.query({ text: "SELECT count(*)::int AS n FROM post_revisions WHERE post_id = $1;", values: [created.id] });
        expect(result.rows[0].n).toBe(0);
    });
});
