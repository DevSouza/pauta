import { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase, setDiscussionStatus } from "./helpers.js";

beforeAll(prepareDatabase);

function list(groupId, cookie, query = "") {
    return call(`/api/v1/groups/${groupId}/discussions${query}`, { cookie });
}

describe("GET /api/v1/groups/[groupId]/discussions", () => {
    test("lista com resumo, papel do usuário e paginação; Leitor também lê", async () => {
        const { group, writer, commenter, reader } = await createScenario();
        const created = await createDiscussion(group.id, writer.cookie, { assignee_ids: [commenter.user.id] });
        await createComment(created.id, commenter.cookie);

        const response = await list(group.id, reader.cookie);
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            group: { id: group.id, name: "Financeiro", archived: false },
            viewer_role: "reader",
            permissions: { can_create: false },
            pagination: { page: 1, per_page: 20, total: 1, total_pages: 1 },
        });
        expect(response.body.discussions[0]).toMatchObject({
            id: created.id,
            number: 1,
            status: "open",
            comments_count: 1,
            author: { id: writer.user.id },
            assignees: [{ id: commenter.user.id }],
        });
        expect(response.body.discussions[0]).not.toHaveProperty("content_md");

        const asWriter = await list(group.id, writer.cookie);
        expect(asWriter.body.permissions.can_create).toBe(true);
    });

    test("resume as tarefas do conteúdo, sem contar as dos comentários", async () => {
        const { group, writer, commenter } = await createScenario();
        const withTasks = await createDiscussion(group.id, writer.cookie, {
            title: "Com tarefas",
            content_md: "## Passos\n- [x] Mapear\n- [ ] Definir limite\n- [ ] Comunicar\n```\n- [ ] exemplo\n```",
        });
        await createComment(withTasks.id, commenter.cookie, "- [ ] tarefa no comentário");
        await createDiscussion(group.id, writer.cookie, { title: "Sem tarefas" });

        const byTitle = Object.fromEntries((await list(group.id, writer.cookie)).body.discussions.map((item) => [item.title, item]));
        expect(byTitle["Com tarefas"].tasks).toEqual({ total: 3, done: 1 });
        expect(byTitle["Sem tarefas"].tasks).toEqual({ total: 0, done: 0 });
    });

    test("quem não é membro recebe 404; sem sessão 401", async () => {
        const { group, outsider } = await createScenario();
        expect((await list(group.id, outsider.cookie)).status).toBe(404);
        expect((await call(`/api/v1/groups/${group.id}/discussions`)).status).toBe(401);
    });

    test("filtra por status, atribuído (id, me, none) e autor; com várias pessoas, casa com qualquer uma", async () => {
        const { group, admin, writer, commenter } = await createScenario();
        const mine = await createDiscussion(group.id, writer.cookie, {
            title: "Minha, da Carla e do admin",
            assignee_ids: [commenter.user.id, admin.user.id],
        });
        const unassigned = await createDiscussion(group.id, writer.cookie, { title: "Sem atribuição" });
        const byAdmin = await createDiscussion(group.id, admin.cookie, { title: "Do admin", assignee_ids: [admin.user.id] });
        await setDiscussionStatus(unassigned.id, writer.cookie, "closed");

        const titles = (response) => response.body.discussions.map((item) => item.title).sort();

        expect(titles(await list(group.id, writer.cookie, "?status=open"))).toEqual([byAdmin.title, mine.title].sort());
        expect(titles(await list(group.id, writer.cookie, "?status=closed"))).toEqual([unassigned.title]);
        expect(titles(await list(group.id, writer.cookie, "?status=all"))).toHaveLength(3);
        expect(titles(await list(group.id, writer.cookie, "?assignee=none"))).toEqual([unassigned.title]);
        expect(titles(await list(group.id, commenter.cookie, "?assignee=me"))).toEqual([mine.title]);
        expect(titles(await list(group.id, writer.cookie, `?assignee=${admin.user.id}`))).toEqual([byAdmin.title, mine.title].sort());
        expect(titles(await list(group.id, admin.cookie, "?author=me"))).toEqual([byAdmin.title]);
        expect(titles(await list(group.id, admin.cookie, `?author=${writer.user.id}&status=open`))).toEqual([mine.title]);
    });

    test("filtros inválidos recebem 400", async () => {
        const { group, writer } = await createScenario();
        for (const query of ["?status=resolvida", "?assignee=fulano", "?author=123", "?page=0", "?per_page=abc"]) {
            const response = await list(group.id, writer.cookie, query);
            expect(response.status).toBe(400);
        }
    });

    test("busca por texto em português (título e conteúdo) e pelo número", async () => {
        const { group, writer } = await createScenario();
        const refunds = await createDiscussion(group.id, writer.cookie, { title: "Aprovação de reembolsos", content_md: "Fluxo atual" });
        const vacations = await createDiscussion(group.id, writer.cookie, { title: "Calendário de férias", content_md: "Escala do time de suporte" });
        await createDiscussion(group.id, writer.cookie, { title: "Outro assunto", content_md: "Nada a ver" });

        const titles = async (q) => (await list(group.id, writer.cookie, `?q=${encodeURIComponent(q)}`)).body.discussions.map((item) => item.title);

        expect(await titles("reembolso")).toEqual([refunds.title]); // singular casa com o plural (stemming)
        expect(await titles("suporte")).toEqual([vacations.title]); // conteúdo
        expect(await titles("Calend")).toEqual([vacations.title]); // pedaço do título
        expect(await titles(`#${refunds.number}`)).toEqual([refunds.title]);
        expect(await titles("inexistentexyz")).toEqual([]);
        expect(await titles("100%_")).toEqual([]); // curingas do LIKE são tratados como texto
    });

    test("busca também nos comentários (menos os excluídos), com a própria discussão à frente", async () => {
        const { group, writer, commenter } = await createScenario();
        const inComment = await createDiscussion(group.id, writer.cookie, { title: "Cartão corporativo", content_md: "Trocar de banco" });
        const inContent = await createDiscussion(group.id, writer.cookie, { title: "Viagens", content_md: "Limite de hospedagem por diária" });
        const deleted = await createDiscussion(group.id, writer.cookie, { title: "Fornecedores", content_md: "Lista atual" });

        await createComment(inComment.id, commenter.cookie, "A hospedagem do evento entra aqui?");
        const removed = await createComment(deleted.id, commenter.cookie, "Precisamos de um orçamento de catering");
        expect((await call(`/api/v1/comments/${removed.id}`, { method: "DELETE", cookie: commenter.cookie })).status).toBe(204);
        // O comentário mais novo sobe "Cartão corporativo" na ordem por atividade; na busca, quem tem no conteúdo vem antes.
        await createComment(inComment.id, writer.cookie, "Sem relação");

        const titles = async (q) => (await list(group.id, writer.cookie, `?q=${encodeURIComponent(q)}`)).body.discussions.map((item) => item.title);

        expect(await titles("hospedagem")).toEqual([inContent.title, inComment.title]);
        expect(await titles("catering")).toEqual([]);
        const filtered = await list(group.id, writer.cookie, "?q=hospedagem&status=closed");
        expect(filtered.body).toMatchObject({ discussions: [], pagination: { total: 0 } });
    });

    test("ordena por atividade: comentário novo sobe a discussão", async () => {
        const { group, writer, commenter } = await createScenario();
        const older = await createDiscussion(group.id, writer.cookie, { title: "Mais antiga" });
        await createDiscussion(group.id, writer.cookie, { title: "Mais nova" });

        expect((await list(group.id, writer.cookie)).body.discussions[0].title).toBe("Mais nova");

        await createComment(older.id, commenter.cookie);
        expect((await list(group.id, writer.cookie)).body.discussions[0].title).toBe("Mais antiga");
    });

    test("paginação com per_page e page; página depois do fim vem vazia com o total certo", async () => {
        const { group, writer } = await createScenario();
        for (let index = 0; index < 5; index += 1) {
            await createDiscussion(group.id, writer.cookie, { title: `Discussão ${index}` });
        }

        const first = await list(group.id, writer.cookie, "?per_page=2&page=1");
        expect(first.body.discussions).toHaveLength(2);
        expect(first.body.pagination).toEqual({ page: 1, per_page: 2, total: 5, total_pages: 3 });

        const last = await list(group.id, writer.cookie, "?per_page=2&page=3");
        expect(last.body.discussions).toHaveLength(1);

        const beyond = await list(group.id, writer.cookie, "?per_page=2&page=9");
        expect(beyond.body.discussions).toHaveLength(0);
        expect(beyond.body.pagination.total).toBe(5);

        const capped = await list(group.id, writer.cookie, "?per_page=500");
        expect(capped.body.pagination.per_page).toBe(100);
    });

    test("não mistura discussões de outros grupos", async () => {
        const { group, admin, writer } = await createScenario();
        const otherGroup = await orchestrator.createGroup({ ownerId: admin.user.id });
        await orchestrator.addMember(otherGroup.id, writer.user.id, ROLES.WRITER);
        await createDiscussion(group.id, writer.cookie, { title: "No Financeiro" });
        await createDiscussion(otherGroup.id, writer.cookie, { title: "No outro" });

        const response = await list(otherGroup.id, writer.cookie);
        expect(response.body.discussions.map((item) => item.title)).toEqual(["No outro"]);
    });
});
