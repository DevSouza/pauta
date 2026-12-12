import database from "infra/database.js";
import { archiveGroup, call, createComment, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

function createTag(groupId, cookie, name, color = "blue") {
    return call(`/api/v1/groups/${groupId}/tags`, { method: "POST", cookie, body: { name, color } });
}
const putTags = (id, cookie, tag_ids) => call(`/api/v1/discussions/${id}/tags`, { method: "PUT", cookie, body: { tag_ids } });
const putDates = (id, cookie, body) => call(`/api/v1/discussions/${id}/dates`, { method: "PUT", cookie, body });
const references = (groupId, cookie, query = "") => call(`/api/v1/groups/${groupId}/references${query}`, { cookie });

async function usernameOf(person) {
    return (await database.query({ text: "SELECT username FROM users WHERE id = $1;", values: [person.user.id] })).rows[0].username;
}

describe("tags do grupo", () => {
    test("só o Administrador cadastra, edita e exclui; todos listam", async () => {
        const { group, admin, writer, reader, outsider } = await createScenario();
        expect((await createTag(group.id, writer.cookie, "x")).status).toBe(403);

        const created = await createTag(group.id, admin.cookie, "  Financeiro  ");
        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ name: "Financeiro", color: "blue" });
        expect((await createTag(group.id, admin.cookie, "financeiro")).status).toBe(400);
        expect((await createTag(group.id, admin.cookie, "outra", "preto")).status).toBe(400);
        expect((await createTag(group.id, admin.cookie, "outra", "#12345g")).status).toBe(400);
        expect((await createTag(group.id, admin.cookie, "outra", "red; x:1")).status).toBe(400);
        expect((await createTag(group.id, admin.cookie, "   ")).status).toBe(400);

        const listed = await call(`/api/v1/groups/${group.id}/tags`, { cookie: reader.cookie });
        expect(listed.body.map((tag) => tag.name)).toEqual(["Financeiro"]);
        expect((await call(`/api/v1/groups/${group.id}/tags`, { cookie: outsider.cookie })).status).toBe(404);

        const path = `/api/v1/groups/${group.id}/tags/${created.body.id}`;
        expect((await call(path, { method: "PATCH", cookie: admin.cookie, body: { color: "red" } })).body).toMatchObject({
            name: "Financeiro",
            color: "red",
        });
        expect((await call(path, { method: "DELETE", cookie: writer.cookie })).status).toBe(403);
        await archiveGroup(group.id, admin.user.id);
        expect((await call(path, { method: "DELETE", cookie: admin.cookie })).status).toBe(403);
    });

    test("marcar discussão: na criação e depois; excluir a tag tira a marca; tag de outro grupo é recusada", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const other = await createScenario();
        const tag = (await createTag(group.id, admin.cookie, "urgente", "red")).body;
        const foreign = (await createTag(other.group.id, other.admin.cookie, "alheia")).body;

        const created = await createDiscussion(group.id, writer.cookie, { tag_ids: [tag.id] });
        expect(created.tags).toEqual([{ id: tag.id, name: "urgente", color: "red" }]);

        expect((await putTags(created.id, commenter.cookie, [])).status).toBe(403);
        expect((await putTags(created.id, writer.cookie, [foreign.id])).status).toBe(400);
        expect((await putTags(created.id, writer.cookie, [])).body.tags).toEqual([]);
        expect((await putTags(created.id, writer.cookie, [tag.id])).body.tags).toHaveLength(1);

        const list = await call(`/api/v1/groups/${group.id}/discussions`, { cookie: writer.cookie });
        expect(list.body.discussions[0].tags).toHaveLength(1);

        await call(`/api/v1/groups/${group.id}/tags/${tag.id}`, { method: "DELETE", cookie: admin.cookie });
        expect((await call(`/api/v1/discussions/${created.id}`, { cookie: writer.cookie })).body.tags).toEqual([]);
    });
});

describe("cor da tag", () => {
    test("aceita uma cor escolhida à mão e permite trocar", async () => {
        const { group, admin } = await createScenario();
        const created = await createTag(group.id, admin.cookie, "marca", "#1A2B3C");
        expect(created.status).toBe(201);
        expect(created.body.color).toBe("#1a2b3c");

        const path = `/api/v1/groups/${group.id}/tags/${created.body.id}`;
        expect((await call(path, { method: "PATCH", cookie: admin.cookie, body: { color: "green" } })).body.color).toBe("green");
    });
});

describe("filtro por tag", () => {
    test("traz só as discussões marcadas; combina com o status; id inválido é 400", async () => {
        const { group, admin, writer } = await createScenario();
        const tag = (await createTag(group.id, admin.cookie, "produto")).body;
        const tagged = await createDiscussion(group.id, writer.cookie, { title: "Com tag", tag_ids: [tag.id] });
        await createDiscussion(group.id, writer.cookie, { title: "Sem tag" });
        const list = (query) => call(`/api/v1/groups/${group.id}/discussions${query}`, { cookie: writer.cookie });

        const filtered = await list(`?tag=${tag.id}&per_page=1`);
        expect(filtered.body.discussions.map((item) => item.id)).toEqual([tagged.id]);
        expect(filtered.body.pagination.total).toBe(1);
        expect((await list(`?tag=${tag.id}&status=closed`)).body.discussions).toEqual([]);
        expect((await list("?tag=abc")).status).toBe(400);
    });
});

describe("datas de início e término", () => {
    test("opcionais na criação, editáveis depois, sem término antes do início", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { start_date: "2026-03-01" });
        expect(created).toMatchObject({ start_date: "2026-03-01", end_date: null });

        const saved = await putDates(created.id, writer.cookie, { start_date: "2026-03-01", end_date: "2026-03-31" });
        expect(saved.body).toMatchObject({ start_date: "2026-03-01", end_date: "2026-03-31" });

        for (const body of [
            { start_date: "2026-03-10", end_date: "2026-03-09" },
            { start_date: "2026-02-30", end_date: null },
            { start_date: "01/03/2026", end_date: null },
            {},
        ]) {
            expect((await putDates(created.id, writer.cookie, body)).status).toBe(400);
        }
        expect((await putDates(created.id, commenter.cookie, { start_date: null, end_date: null })).status).toBe(403);

        const cleared = await putDates(created.id, writer.cookie, { start_date: null, end_date: null });
        expect(cleared.body).toMatchObject({ start_date: null, end_date: null });

        await setDiscussionStatus(created.id, writer.cookie, "closed");
        expect((await putDates(created.id, writer.cookie, { start_date: null, end_date: null })).status).toBe(403);
    });
});

describe("menções e referências", () => {
    test("menção é gravada pelo id e acompanha a troca de username", async () => {
        const { group, writer, commenter, outsider } = await createScenario();
        const username = await usernameOf(commenter);
        const stranger = await usernameOf(outsider);
        const text = `Olá @${username} e @${stranger}, \`@${username}\``;
        const created = await createDiscussion(group.id, writer.cookie, { content_md: text });
        expect(created.content_md).toBe(text);

        const raw = async (id) => (await database.query({ text: "SELECT content_md FROM posts WHERE id = $1;", values: [id] })).rows[0].content_md;
        expect(await raw(created.id)).toBe(`Olá <@${commenter.user.id}> e @${stranger}, \`@${username}\``);

        const comment = await createComment(created.id, writer.cookie, `oi @${username.toUpperCase()}`);
        expect(comment.content_md).toBe(`oi @${username}`);
        expect(await raw(comment.id)).toBe(`oi <@${commenter.user.id}>`);

        await database.query({ text: "UPDATE users SET username = 'novo_nome_x1' WHERE id = $1;", values: [commenter.user.id] });
        const detail = await call(`/api/v1/discussions/${created.id}`, { cookie: writer.cookie });
        expect(detail.body.content_md).toContain("Olá @novo_nome_x1");
        const comments = await call(`/api/v1/discussions/${created.id}/comments`, { cookie: writer.cookie });
        expect(comments.body[0].content_md).toBe("oi @novo_nome_x1");

        // Salvar o texto como veio não cria versão nova.
        const same = await call(`/api/v1/discussions/${created.id}`, {
            method: "PATCH",
            cookie: writer.cookie,
            body: { content_md: detail.body.content_md },
        });
        expect(same.body.revisions_count).toBe(1);
        const revisions = await call(`/api/v1/posts/${created.id}/revisions`, { cookie: writer.cookie });
        expect(revisions.body[0].content_md).toContain("@novo_nome_x1");
    });

    test("token escrito à mão de alguém de fora não revela o nome", async () => {
        const { group, writer, outsider } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { content_md: `<@${outsider.user.id}>` });
        expect(created.content_md).toBe("@usuario-removido");
    });

    test("referências: membros ativos e discussões com título e status, só do grupo", async () => {
        const { group, writer, reader, outsider } = await createScenario();
        const first = await createDiscussion(group.id, writer.cookie, { title: "Orçamento anual" });
        await createDiscussion(group.id, writer.cookie, { title: "Outra coisa" });

        const byNumber = await references(group.id, reader.cookie, `?numbers=${first.number},999`);
        expect(byNumber.body.discussions).toEqual([{ id: first.id, number: first.number, title: "Orçamento anual", status: "open" }]);
        expect(byNumber.body.members.map((member) => member.id)).toContain(writer.user.id);
        expect(JSON.stringify(byNumber.body)).not.toContain("email");

        expect((await references(group.id, reader.cookie, "?q=orça")).body.discussions.map((item) => item.id)).toEqual([first.id]);
        expect((await references(group.id, reader.cookie)).body.discussions).toHaveLength(2);
        expect((await references(group.id, outsider.cookie)).status).toBe(404);
    });
});

describe("caixinhas de tarefa (edição com base_revision)", () => {
    test("salva a partir da versão atual e recusa uma versão antiga, na discussão e no comentário", async () => {
        const { group, writer, commenter } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { content_md: "- [ ] um" });
        const path = `/api/v1/discussions/${created.id}`;
        const patch = (url, cookie, body) => call(url, { method: "PATCH", cookie, body });

        const saved = await patch(path, writer.cookie, { content_md: "- [x] um", base_revision: 1 });
        expect(saved.status).toBe(200);
        expect(saved.body).toMatchObject({ content_md: "- [x] um", revisions_count: 2 });
        expect((await patch(path, writer.cookie, { content_md: "- [ ] um", base_revision: 1 })).status).toBe(400);

        const comment = await createComment(created.id, commenter.cookie, "- [ ] c");
        const commentPath = `/api/v1/comments/${comment.id}`;
        expect((await patch(commentPath, commenter.cookie, { content_md: "- [x] c", base_revision: 1 })).status).toBe(200);
        expect((await patch(commentPath, commenter.cookie, { content_md: "- [ ] c", base_revision: 1 })).status).toBe(400);
    });
});
