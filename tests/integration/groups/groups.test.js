import orchestrator from "tests/orchestrator.js";
import { call, groupWithAdmin, insertDiscussion, memberWithRole } from "tests/integration/groups/helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("POST /api/v1/groups", () => {
    test("sem sessão responde 401", async () => {
        const response = await call("POST", "/api/v1/groups", { body: { name: "Financeiro" } });
        expect(response.status).toBe(401);
    });

    test("cria o grupo e o criador vira Administrador", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();

        const response = await call("POST", "/api/v1/groups", {
            cookie,
            body: { name: "  Produto   e Design ", description: "Decisões do time de produto." },
        });

        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({
            name: "Produto e Design",
            description: "Decisões do time de produto.",
            role: "admin",
            archived_at: null,
            members_count: 1,
            open_discussions_count: 0,
        });

        const members = await call("GET", `/api/v1/groups/${response.body.id}/members`, { cookie });
        expect(members.body).toEqual([expect.objectContaining({ role: "admin", user: expect.objectContaining({ id: user.id }) })]);
    });

    test("nome vazio ou longo demais responde 400", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();

        for (const name of ["", "   ", undefined, "x".repeat(81)]) {
            const response = await call("POST", "/api/v1/groups", { cookie, body: { name } });
            expect(response.status).toBe(400);
            expect(response.body.name).toBe("ValidationError");
        }
    });
});

describe("GET /api/v1/groups", () => {
    test("lista só os grupos em que o usuário é membro ativo, com papel e contagens", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();
        const other = await orchestrator.createUser();

        const mine = await orchestrator.createGroup({ ownerId: user.id, name: "B Meu grupo" });
        const asReader = await orchestrator.createGroup({ ownerId: other.id, name: "A Como leitor" });
        await orchestrator.addMember(asReader.id, user.id, "reader");
        const archived = await orchestrator.createGroup({ ownerId: user.id, name: "A Arquivado", archived: true });
        await orchestrator.createGroup({ ownerId: user.id, name: "Na lixeira", deleted: true });
        const left = await orchestrator.createGroup({ ownerId: other.id, name: "Saí" });
        await orchestrator.addMember(left.id, user.id, "writer", { left: true });
        await orchestrator.createGroup({ ownerId: other.id, name: "De outra pessoa" });

        await insertDiscussion(mine.id, user.id);
        await insertDiscussion(mine.id, user.id);
        await insertDiscussion(mine.id, user.id, { status: "closed" });

        const response = await call("GET", "/api/v1/groups", { cookie });

        expect(response.status).toBe(200);
        // Ativos em ordem alfabética, arquivados no fim.
        expect(response.body.map((group) => group.id)).toEqual([asReader.id, mine.id, archived.id]);
        expect(response.body[0]).toMatchObject({ role: "reader", members_count: 2 });
        expect(response.body[1]).toMatchObject({ role: "admin", open_discussions_count: 2 });
        expect(response.body[2].archived_at).not.toBeNull();
    });

    test("sem sessão responde 401", async () => {
        const response = await call("GET", "/api/v1/groups");
        expect(response.status).toBe(401);
    });
});

describe("GET /api/v1/groups/[groupId]", () => {
    test("membro vê o grupo com o próprio papel", async () => {
        const { group } = await groupWithAdmin({ name: "Operações" });
        const { cookie } = await memberWithRole(group.id, "commenter");

        const response = await call("GET", `/api/v1/groups/${group.id}`, { cookie });
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ id: group.id, name: "Operações", role: "commenter", members_count: 2 });
    });

    test("não-membro, ex-membro, id inválido e grupo na lixeira respondem 404", async () => {
        const { group, admin } = await groupWithAdmin();
        const outsider = await orchestrator.createAuthenticatedUser();
        const former = await orchestrator.createAuthenticatedUser();
        await orchestrator.addMember(group.id, former.user.id, "writer", { left: true });
        const trashed = await orchestrator.createGroup({ ownerId: admin.id, deleted: true });
        const adminCookie = orchestrator.sessionCookie(await orchestrator.createSession(admin.id));

        for (const [cookie, groupId] of [
            [outsider.cookie, group.id],
            [former.cookie, group.id],
            [adminCookie, "nao-e-uuid"],
            [adminCookie, trashed.id],
        ]) {
            const response = await call("GET", `/api/v1/groups/${groupId}`, { cookie });
            expect(response.status).toBe(404);
        }
    });
});

describe("PATCH /api/v1/groups/[groupId]", () => {
    test("Administrador edita nome e descrição", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Antigo" });

        const response = await call("PATCH", `/api/v1/groups/${group.id}`, {
            cookie,
            body: { name: "Novo nome", description: "Nova descrição" },
        });
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ name: "Novo nome", description: "Nova descrição" });
    });

    test("Escritor recebe 403 e não-membro 404", async () => {
        const { group } = await groupWithAdmin();
        const writer = await memberWithRole(group.id, "writer");
        const outsider = await orchestrator.createAuthenticatedUser();

        expect((await call("PATCH", `/api/v1/groups/${group.id}`, { cookie: writer.cookie, body: { name: "X" } })).status).toBe(403);
        expect((await call("PATCH", `/api/v1/groups/${group.id}`, { cookie: outsider.cookie, body: { name: "X" } })).status).toBe(404);
    });

    test("corpo sem campos responde 400", async () => {
        const { group, cookie } = await groupWithAdmin();
        const response = await call("PATCH", `/api/v1/groups/${group.id}`, { cookie, body: {} });
        expect(response.status).toBe(400);
    });
});
