import orchestrator from "tests/orchestrator.js";
import { call, getDiscussion, getMembership, groupWithAdmin, insertDiscussion, memberWithRole } from "tests/integration/groups/helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("GET /api/v1/groups/[groupId]/members", () => {
    test("qualquer membro vê os membros ativos, Administradores primeiro, sem e-mail", async () => {
        const { group, admin } = await groupWithAdmin();
        const reader = await memberWithRole(group.id, "reader", { name: "Bruno Leitor" });
        const writer = await memberWithRole(group.id, "writer", { name: "Ana Escritora" });
        const former = await orchestrator.createUser();
        await orchestrator.addMember(group.id, former.id, "writer", { left: true });
        const suspended = await orchestrator.createUser();
        await orchestrator.addMember(group.id, suspended.id, "writer", { suspended: true });

        const response = await call("GET", `/api/v1/groups/${group.id}/members`, { cookie: reader.cookie });

        expect(response.status).toBe(200);
        expect(response.body.map((member) => member.user.id)).toEqual([admin.id, writer.user.id, reader.user.id]);
        expect(response.body[2]).toMatchObject({ role: "reader", user: { name: "Bruno Leitor" } });
        expect(JSON.stringify(response.body)).not.toContain("@");
    });

    test("não-membro recebe 404", async () => {
        const { group } = await groupWithAdmin();
        const outsider = await orchestrator.createAuthenticatedUser();
        expect((await call("GET", `/api/v1/groups/${group.id}/members`, { cookie: outsider.cookie })).status).toBe(404);
    });
});

describe("PATCH /api/v1/groups/[groupId]/members/[userId]", () => {
    test("Administrador altera o papel", async () => {
        const { group, cookie } = await groupWithAdmin();
        const reader = await memberWithRole(group.id, "reader");

        const response = await call("PATCH", `/api/v1/groups/${group.id}/members/${reader.user.id}`, {
            cookie,
            body: { role: "writer" },
        });
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ role: "writer", user: { id: reader.user.id } });
    });

    test("Escritor recebe 403; papel inválido 400; quem não é membro 404", async () => {
        const { group, cookie } = await groupWithAdmin();
        const writer = await memberWithRole(group.id, "writer");
        const reader = await memberWithRole(group.id, "reader");
        const outsider = await orchestrator.createUser();

        const asWriter = await call("PATCH", `/api/v1/groups/${group.id}/members/${reader.user.id}`, {
            cookie: writer.cookie,
            body: { role: "admin" },
        });
        expect(asWriter.status).toBe(403);

        const invalidRole = await call("PATCH", `/api/v1/groups/${group.id}/members/${reader.user.id}`, {
            cookie,
            body: { role: "dono" },
        });
        expect(invalidRole.status).toBe(400);

        const notMember = await call("PATCH", `/api/v1/groups/${group.id}/members/${outsider.id}`, { cookie, body: { role: "writer" } });
        expect(notMember.status).toBe(404);
    });

    test("não rebaixa o último Administrador, mas rebaixa quando há outro", async () => {
        const { group, admin, cookie } = await groupWithAdmin();

        const last = await call("PATCH", `/api/v1/groups/${group.id}/members/${admin.id}`, { cookie, body: { role: "writer" } });
        expect(last.status).toBe(400);
        expect(last.body.message).toMatch(/pelo menos um Administrador/);

        await memberWithRole(group.id, "admin");
        const ok = await call("PATCH", `/api/v1/groups/${group.id}/members/${admin.id}`, { cookie, body: { role: "writer" } });
        expect(ok.status).toBe(200);
    });

    test("rebaixar para Leitor tira a pessoa de responsável só nas discussões daquele grupo", async () => {
        const { group, admin, cookie } = await groupWithAdmin();
        const commenter = await memberWithRole(group.id, "commenter");
        const otherGroup = await orchestrator.createGroup({ ownerId: admin.id });
        await orchestrator.addMember(otherGroup.id, commenter.user.id, "commenter");

        const here = await insertDiscussion(group.id, admin.id, { assigneeId: commenter.user.id });
        const there = await insertDiscussion(otherGroup.id, admin.id, { assigneeId: commenter.user.id });

        const response = await call("PATCH", `/api/v1/groups/${group.id}/members/${commenter.user.id}`, {
            cookie,
            body: { role: "reader" },
        });
        expect(response.status).toBe(200);

        expect((await getDiscussion(here.id)).assignee_id).toBeNull();
        expect((await getDiscussion(there.id)).assignee_id).toBe(commenter.user.id);
    });
});

describe("DELETE /api/v1/groups/[groupId]/members/[userId]", () => {
    test("Administrador remove um membro: ele perde o acesso e deixa de ser responsável", async () => {
        const { group, admin, cookie } = await groupWithAdmin();
        const writer = await memberWithRole(group.id, "writer");
        const discussion = await insertDiscussion(group.id, admin.id, { assigneeId: writer.user.id });

        const response = await call("DELETE", `/api/v1/groups/${group.id}/members/${writer.user.id}`, { cookie });
        expect(response.status).toBe(200);

        expect((await getMembership(group.id, writer.user.id)).left_at).not.toBeNull();
        expect((await getDiscussion(discussion.id)).assignee_id).toBeNull();
        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie: writer.cookie })).status).toBe(404);
    });

    test("membro sai do grupo sozinho; Leitor não remove outros", async () => {
        const { group } = await groupWithAdmin();
        const reader = await memberWithRole(group.id, "reader");
        const writer = await memberWithRole(group.id, "writer");

        expect((await call("DELETE", `/api/v1/groups/${group.id}/members/${writer.user.id}`, { cookie: reader.cookie })).status).toBe(403);
        expect((await call("DELETE", `/api/v1/groups/${group.id}/members/${reader.user.id}`, { cookie: reader.cookie })).status).toBe(200);
        expect((await call("GET", "/api/v1/groups", { cookie: reader.cookie })).body).toEqual([]);
    });

    test("último Administrador não sai nem é removido", async () => {
        const { group, admin, cookie } = await groupWithAdmin();

        const leave = await call("DELETE", `/api/v1/groups/${group.id}/members/${admin.id}`, { cookie });
        expect(leave.status).toBe(400);

        const secondAdmin = await memberWithRole(group.id, "admin");
        expect((await call("DELETE", `/api/v1/groups/${group.id}/members/${admin.id}`, { cookie })).status).toBe(200);

        // Agora o segundo é o último.
        const lastLeave = await call("DELETE", `/api/v1/groups/${group.id}/members/${secondAdmin.user.id}`, {
            cookie: secondAdmin.cookie,
        });
        expect(lastLeave.status).toBe(400);
    });

    test("remover quem já saiu responde 404", async () => {
        const { group, cookie } = await groupWithAdmin();
        const former = await orchestrator.createUser();
        await orchestrator.addMember(group.id, former.id, "writer", { left: true });

        expect((await call("DELETE", `/api/v1/groups/${group.id}/members/${former.id}`, { cookie })).status).toBe(404);
        expect((await call("DELETE", `/api/v1/groups/${group.id}/members/nao-e-uuid`, { cookie })).status).toBe(404);
    });
});
