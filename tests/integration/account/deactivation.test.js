import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

async function createDiscussion(groupId, authorId, assigneeId) {
    const number = (
        await database.query({
            text: "UPDATE groups SET last_discussion_number = last_discussion_number + 1 WHERE id = $1 RETURNING last_discussion_number;",
            values: [groupId],
        })
    ).rows[0].last_discussion_number;
    const result = await database.query({
        text: "INSERT INTO posts (group_id, number, author_id, title, status) VALUES ($1, $2, $3, 'Tema', 'open') RETURNING *;",
        values: [groupId, number, authorId],
    });
    await database.query({
        text: "INSERT INTO post_assignees (post_id, user_id, assigned_by) VALUES ($1, $2, $3);",
        values: [result.rows[0].id, assigneeId, authorId],
    });
    return result.rows[0];
}

async function assigneeIdsOf(discussionId) {
    const result = await database.query({ text: "SELECT user_id FROM post_assignees WHERE post_id = $1;", values: [discussionId] });
    return result.rows.map((row) => row.user_id);
}

describe("DELETE /api/v1/user (desativar conta)", () => {
    test("pede a senha", async () => {
        const created = await orchestrator.createUser();
        const { cookie } = await login(created.email, created.password);

        const response = await call("/api/v1/user", { method: "DELETE", cookie, body: { password: "errada-errada-1" } });
        expect(response.status).toBe(400);
        expect((await call("/api/v1/user", { cookie })).status).toBe(200);
    });

    test("bloqueia o único administrador ativo de um grupo", async () => {
        const owner = await orchestrator.createUser();
        const { cookie } = await login(owner.email, owner.password);
        const group = await orchestrator.createGroup({ ownerId: owner.id, name: "Financeiro" });

        // Outro admin suspenso (conta desativada) não conta.
        const suspendedAdmin = await orchestrator.createUser({ deleted: true });
        await orchestrator.addMember(group.id, suspendedAdmin.id, "admin", { suspended: true });

        const response = await call("/api/v1/user", { method: "DELETE", cookie, body: { password: owner.password } });
        expect(response.status).toBe(400);
        expect(response.body.message).toContain('"Financeiro"');

        // Com outro administrador ativo, pode sair.
        const otherAdmin = await orchestrator.createUser();
        await orchestrator.addMember(group.id, otherAdmin.id, "admin");
        expect((await call("/api/v1/user", { method: "DELETE", cookie, body: { password: owner.password } })).status).toBe(200);
    });

    test("grupo na lixeira não bloqueia", async () => {
        const owner = await orchestrator.createUser();
        const { cookie } = await login(owner.email, owner.password);
        await orchestrator.createGroup({ ownerId: owner.id, deleted: true });

        expect((await call("/api/v1/user", { method: "DELETE", cookie, body: { password: owner.password } })).status).toBe(200);
    });

    test("desativa: suspende participações, tira das atribuições, encerra sessões e avisa por e-mail", async () => {
        const admin = await orchestrator.createUser();
        const member = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: admin.id });
        await orchestrator.addMember(group.id, member.id, "writer");
        const left = await orchestrator.createGroup({ ownerId: admin.id });
        await orchestrator.addMember(left.id, member.id, "reader", { left: true });
        const discussion = await createDiscussion(group.id, admin.id, member.id);

        const first = await login(member.email, member.password);
        const second = await login(member.email, member.password);
        const cursor = await orchestrator.mailCursor(member.email);

        const response = await call("/api/v1/user", { method: "DELETE", cookie: first.cookie, body: { password: member.password } });
        expect(response.status).toBe(200);
        expect(response.headers.getSetCookie().find((value) => value.startsWith("pauta_session="))).toMatch(/Max-Age=0/i);
        const days = (new Date(response.body.reactivation_deadline) - new Date(response.body.deleted_at)) / (24 * 60 * 60 * 1000);
        expect(days).toBeCloseTo(30, 5);

        expect((await call("/api/v1/user", { cookie: first.cookie })).status).toBe(401);
        expect((await call("/api/v1/user", { cookie: second.cookie })).status).toBe(401);

        const memberships = (
            await database.query({ text: "SELECT group_id, suspended_at, left_at FROM memberships WHERE user_id = $1;", values: [member.id] })
        ).rows;
        expect(memberships.find((row) => row.group_id === group.id).suspended_at).not.toBeNull();
        expect(memberships.find((row) => row.group_id === left.id).suspended_at).toBeNull();

        expect(await assigneeIdsOf(discussion.id)).toEqual([]);

        expect((await orchestrator.getLastEmail(member.email, { after: cursor })).subject).toBe("Sua conta do Pauta foi desativada");
    });
});

describe("reativação pelo login", () => {
    test("sem `reactivate`, responde 403 AccountDeactivatedError (só com a senha certa)", async () => {
        const created = await orchestrator.createUser({ deleted: true });

        const wrong = await login(created.email, "errada-errada-1");
        expect(wrong.status).toBe(401);

        const response = await login(created.email, created.password);
        expect(response.status).toBe(403);
        expect(response.body.name).toBe("AccountDeactivatedError");
        expect(response.body.reactivation_deadline).toEqual(expect.any(String));
        expect(response.cookie).toBeNull();
    });

    test("com `reactivate: true`, reativa, volta aos grupos (não às atribuições) e entra", async () => {
        const admin = await orchestrator.createUser();
        const member = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: admin.id });
        await orchestrator.addMember(group.id, member.id, "commenter");
        const discussion = await createDiscussion(group.id, admin.id, member.id);

        const before = await login(member.email, member.password);
        await call("/api/v1/user", { method: "DELETE", cookie: before.cookie, body: { password: member.password } });

        const response = await login(member.email, member.password, { reactivate: true });
        expect(response.status).toBe(201);
        expect(response.body.reactivated).toBe(true);

        const row = (await database.query({ text: "SELECT deleted_at FROM users WHERE id = $1;", values: [member.id] })).rows[0];
        expect(row.deleted_at).toBeNull();
        const membership = (
            await database.query({
                text: "SELECT suspended_at FROM memberships WHERE user_id = $1 AND group_id = $2;",
                values: [member.id, group.id],
            })
        ).rows[0];
        expect(membership.suspended_at).toBeNull();
        expect(await assigneeIdsOf(discussion.id)).toEqual([]);

        expect((await call("/api/v1/user", { cookie: response.cookie })).status).toBe(200);
    });

    test("depois de 30 dias não reativa (resposta genérica)", async () => {
        const created = await orchestrator.createUser({ deleted: true });
        await database.query({ text: "UPDATE users SET deleted_at = now() - interval '31 days' WHERE id = $1;", values: [created.id] });

        const response = await login(created.email, created.password, { reactivate: true });
        expect(response.status).toBe(401);
        expect(response.body.message).toBe("E-mail, username ou senha incorretos.");
    });

    test("conta desativada não aparece como disponível no cadastro (e-mail continua reservado)", async () => {
        const created = await orchestrator.createUser({ deleted: true });
        const cursor = await orchestrator.mailCursor(created.email);
        const response = await call("/api/v1/users", {
            method: "POST",
            body: { name: "Outra", username: orchestrator.uniqueUsername(), email: created.email, password: "uma-senha-boa-123" },
        });
        expect(response.status).toBe(201);
        const count = (await database.query({ text: "SELECT count(*)::int AS n FROM users WHERE email = $1;", values: [created.email] })).rows[0].n;
        expect(count).toBe(1);
        expect((await orchestrator.getLastEmail(created.email, { after: cursor })).subject).toBe("Você já tem uma conta no Pauta");
    });
});
