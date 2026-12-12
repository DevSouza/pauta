import database from "infra/database.js";
import { archiveGroup, call, createComment, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

function reply(discussionId, cookie, parentId, content = "Respondendo.") {
    return call(`/api/v1/discussions/${discussionId}/comments`, { method: "POST", cookie, body: { content_md: content, parent_id: parentId } });
}

function listComments(discussionId, cookie) {
    return call(`/api/v1/discussions/${discussionId}/comments`, { cookie });
}

describe("discussões e comentários na mesma tabela (posts)", () => {
    test("discussão é a linha sem parent_id; comentário aponta para ela em parent_id e root_id", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const comment = await createComment(created.id, commenter.cookie);

        const rows = (
            await database.query({
                text: "SELECT id, parent_id, root_id, group_id, number, title, status FROM posts WHERE id = ANY($1::uuid[]);",
                values: [[created.id, comment.id]],
            })
        ).rows;
        const discussionRow = rows.find((row) => row.id === created.id);
        const commentRow = rows.find((row) => row.id === comment.id);

        expect(discussionRow).toMatchObject({ parent_id: null, root_id: null, group_id: group.id, number: created.number, status: "open" });
        expect(commentRow).toMatchObject({ parent_id: created.id, root_id: created.id, group_id: group.id, number: null, title: null, status: null });
        expect(comment.parent_id).toBe(created.id);
    });

    test("o banco recusa comentário com campos de discussão", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        await expect(
            database.query({
                text: "INSERT INTO posts (group_id, parent_id, root_id, author_id, content_md, status) VALUES ($1, $2, $2, $3, 'x', 'open');",
                values: [group.id, created.id, commenter.user.id],
            }),
        ).rejects.toThrow();
    });
});

describe("respostas encadeadas", () => {
    test("responde a um comentário e a uma resposta; a lista traz a cadeia em ordem, com parent_id", async () => {
        const { group, writer, commenter, otherCommenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const first = await createComment(created.id, commenter.cookie, "Acima de R$ 500 precisa de segunda aprovação?");

        const answer = await reply(created.id, otherCommenter.cookie, first.id, "Sim, a diretoria aprova.");
        expect(answer.status).toBe(201);
        expect(answer.body).toMatchObject({ discussion_id: created.id, parent_id: first.id, deleted: false });

        const nested = await reply(created.id, commenter.cookie, answer.body.id, "Combinado, vou atualizar o diagrama.");
        expect(nested.status).toBe(201);
        expect(nested.body.parent_id).toBe(answer.body.id);

        const listed = await listComments(created.id, reader.cookie);
        expect(listed.status).toBe(200);
        expect(listed.body.map((item) => [item.id, item.parent_id])).toEqual([
            [first.id, created.id],
            [answer.body.id, first.id],
            [nested.body.id, answer.body.id],
        ]);

        const detail = await call(`/api/v1/discussions/${created.id}`, { cookie: reader.cookie });
        expect(detail.body.comments_count).toBe(3);
    });

    test("parent_id igual ao id da discussão (ou ausente) é comentário direto", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);

        const direct = await reply(created.id, commenter.cookie, created.id);
        expect(direct.status).toBe(201);
        expect(direct.body.parent_id).toBe(created.id);
    });

    test("não responde a comentário de outra discussão, inexistente, excluído ou com id inválido", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const otherDiscussion = await createDiscussion(group.id, writer.cookie, { title: "Outro assunto" });
        const elsewhere = await createComment(otherDiscussion.id, commenter.cookie);
        const removed = await createComment(created.id, commenter.cookie, "Vou apagar");
        await call(`/api/v1/comments/${removed.id}`, { method: "DELETE", cookie: commenter.cookie });

        for (const parentId of [elsewhere.id, removed.id, "00000000-0000-4000-8000-000000000000", "nao-e-uuid", otherDiscussion.id]) {
            const response = await reply(created.id, commenter.cookie, parentId);
            expect(response.status).toBe(400);
            expect(response.body.name).toBe("ValidationError");
        }
    });

    test("responder segue as regras de comentar: Leitor 403, discussão fechada 403, grupo arquivado 403", async () => {
        const { group, admin, writer, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const first = await createComment(created.id, commenter.cookie);

        expect((await reply(created.id, reader.cookie, first.id)).status).toBe(403);

        await setDiscussionStatus(created.id, writer.cookie, "closed");
        expect((await reply(created.id, commenter.cookie, first.id)).status).toBe(403);
        const listedClosed = await listComments(created.id, commenter.cookie);
        expect(listedClosed.body[0].permissions.can_reply).toBe(false);

        await setDiscussionStatus(created.id, writer.cookie, "open");
        await archiveGroup(group.id, admin.user.id);
        expect((await reply(created.id, commenter.cookie, first.id)).status).toBe(403);
    });

    test("can_reply: verdadeiro para Comentarista+ com a discussão aberta", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        await createComment(created.id, writer.cookie);

        expect((await listComments(created.id, commenter.cookie)).body[0].permissions.can_reply).toBe(true);
        expect((await listComments(created.id, reader.cookie)).body[0].permissions.can_reply).toBe(false);
    });
});

describe("exclusão no meio de uma cadeia", () => {
    test("comentário excluído com respostas vira marcador sem autor nem texto; sem respostas, some", async () => {
        const { group, writer, commenter, otherCommenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const parent = await createComment(created.id, commenter.cookie, "Pergunta original");
        const child = (await reply(created.id, otherCommenter.cookie, parent.id, "Resposta")).body;
        const lonely = await createComment(created.id, commenter.cookie, "Comentário solto");

        expect((await call(`/api/v1/comments/${parent.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(204);
        expect((await call(`/api/v1/comments/${lonely.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(204);

        const listed = (await listComments(created.id, writer.cookie)).body;
        expect(listed.map((item) => item.id)).toEqual([parent.id, child.id]);
        expect(listed[0]).toMatchObject({
            id: parent.id,
            parent_id: created.id,
            deleted: true,
            author: null,
            content_md: null,
            permissions: { can_edit: false, can_delete: false, can_reply: false },
        });
        expect(listed[1]).toMatchObject({ id: child.id, parent_id: parent.id, deleted: false, content_md: "Resposta" });

        // O marcador não conta como comentário, e a API trata o excluído como inexistente.
        const detail = await call(`/api/v1/discussions/${created.id}`, { cookie: writer.cookie });
        expect(detail.body.comments_count).toBe(1);
        expect((await call(`/api/v1/comments/${parent.id}`, { method: "PATCH", cookie: commenter.cookie, body: { content_md: "x" } })).status).toBe(
            404,
        );
    });

    test("quando a última resposta também é excluída, o ramo inteiro some", async () => {
        const { group, writer, commenter, otherCommenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie);
        const parent = await createComment(created.id, commenter.cookie);
        const child = (await reply(created.id, otherCommenter.cookie, parent.id)).body;
        const grandchild = (await reply(created.id, commenter.cookie, child.id)).body;

        await call(`/api/v1/comments/${parent.id}`, { method: "DELETE", cookie: commenter.cookie });
        await call(`/api/v1/comments/${child.id}`, { method: "DELETE", cookie: otherCommenter.cookie });
        expect((await listComments(created.id, writer.cookie)).body.map((item) => [item.id, item.deleted])).toEqual([
            [parent.id, true],
            [child.id, true],
            [grandchild.id, false],
        ]);

        await call(`/api/v1/comments/${grandchild.id}`, { method: "DELETE", cookie: commenter.cookie });
        expect((await listComments(created.id, writer.cookie)).body).toEqual([]);
    });
});
