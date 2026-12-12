import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, groupWithAdmin, memberWithRole } from "tests/integration/groups/helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("arquivar e desarquivar", () => {
    test("Administrador arquiva; o grupo fica somente leitura até desarquivar", async () => {
        const { group, cookie } = await groupWithAdmin();

        const archived = await call("POST", `/api/v1/groups/${group.id}/archive`, { cookie });
        expect(archived.status).toBe(200);
        expect(archived.body.archived_at).not.toBeNull();

        // Leitura continua funcionando.
        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie })).status).toBe(200);
        expect((await call("GET", `/api/v1/groups/${group.id}/members`, { cookie })).status).toBe(200);

        // Escritas bloqueadas, inclusive para o Administrador.
        const edit = await call("PATCH", `/api/v1/groups/${group.id}`, { cookie, body: { name: "Outro" } });
        expect(edit.status).toBe(403);
        const invite = await call("POST", `/api/v1/groups/${group.id}/invitations`, {
            cookie,
            body: { email: orchestrator.uniqueEmail(), role: "reader" },
        });
        expect(invite.status).toBe(403);

        // Arquivar de novo é erro de validação.
        expect((await call("POST", `/api/v1/groups/${group.id}/archive`, { cookie })).status).toBe(400);

        const unarchived = await call("DELETE", `/api/v1/groups/${group.id}/archive`, { cookie });
        expect(unarchived.status).toBe(200);
        expect(unarchived.body.archived_at).toBeNull();
        expect((await call("PATCH", `/api/v1/groups/${group.id}`, { cookie, body: { name: "Outro" } })).status).toBe(200);
    });

    test("Escritor não arquiva nem desarquiva", async () => {
        const { group } = await groupWithAdmin();
        const writer = await memberWithRole(group.id, "writer");

        expect((await call("POST", `/api/v1/groups/${group.id}/archive`, { cookie: writer.cookie })).status).toBe(403);
    });

    test("membro pode sair de um grupo arquivado", async () => {
        const { group } = await groupWithAdmin({ archived: true });
        const reader = await memberWithRole(group.id, "reader");

        const response = await call("DELETE", `/api/v1/groups/${group.id}/members/${reader.user.id}`, { cookie: reader.cookie });
        expect(response.status).toBe(200);
    });
});

describe("lixeira", () => {
    test("excluir exige o nome exato e ser Administrador", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Financeiro" });
        const writer = await memberWithRole(group.id, "writer");

        const wrongName = await call("DELETE", `/api/v1/groups/${group.id}`, { cookie, body: { confirm_name: "financeiro" } });
        expect(wrongName.status).toBe(400);

        const noName = await call("DELETE", `/api/v1/groups/${group.id}`, { cookie });
        expect(noName.status).toBe(400);

        const notAdmin = await call("DELETE", `/api/v1/groups/${group.id}`, {
            cookie: writer.cookie,
            body: { confirm_name: "Financeiro" },
        });
        expect(notAdmin.status).toBe(403);
    });

    test("grupo excluído some para todos, cancela convites e aparece na lixeira dos Administradores", async () => {
        const { group, cookie, admin } = await groupWithAdmin({ name: "Marketing" });
        const otherAdmin = await memberWithRole(group.id, "admin");
        const writer = await memberWithRole(group.id, "writer");

        const invited = await call("POST", `/api/v1/groups/${group.id}/invitations`, {
            cookie,
            body: { email: orchestrator.uniqueEmail(), role: "reader" },
        });
        expect(invited.status).toBe(201);

        const deleted = await call("DELETE", `/api/v1/groups/${group.id}`, { cookie, body: { confirm_name: "Marketing" } });
        expect(deleted.status).toBe(200);
        expect(deleted.body).toMatchObject({ id: group.id, name: "Marketing" });
        expect(new Date(deleted.body.purge_at).getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);

        // Ninguém acessa mais.
        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie })).status).toBe(404);
        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie: writer.cookie })).status).toBe(404);
        expect((await call("GET", "/api/v1/groups", { cookie })).body.map((g) => g.id)).not.toContain(group.id);

        // Convite pendente foi cancelado.
        const invitation = await database.query({ text: "SELECT status FROM invitations WHERE id = $1;", values: [invited.body.id] });
        expect(invitation.rows[0].status).toBe("revoked");

        // Lixeira: Administradores veem; Escritor não.
        const trash = await call("GET", "/api/v1/trash", { cookie: otherAdmin.cookie });
        expect(trash.status).toBe(200);
        expect(trash.body).toEqual([
            expect.objectContaining({
                id: group.id,
                name: "Marketing",
                days_remaining: 30,
                deleted_by: expect.objectContaining({ id: admin.id }),
            }),
        ]);
        expect((await call("GET", "/api/v1/trash", { cookie: writer.cookie })).body).toEqual([]);
    });

    test("outro Administrador restaura; o grupo volta com os membros", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Restaurável" });
        const otherAdmin = await memberWithRole(group.id, "admin");
        const reader = await memberWithRole(group.id, "reader");

        await call("DELETE", `/api/v1/groups/${group.id}`, { cookie, body: { confirm_name: "Restaurável" } });

        expect((await call("POST", `/api/v1/groups/${group.id}/restore`, { cookie: reader.cookie })).status).toBe(404);

        const restored = await call("POST", `/api/v1/groups/${group.id}/restore`, { cookie: otherAdmin.cookie });
        expect(restored.status).toBe(200);
        expect(restored.body).toMatchObject({ id: group.id, role: "admin", members_count: 3 });

        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie: reader.cookie })).status).toBe(200);
        expect((await call("GET", "/api/v1/trash", { cookie })).body).toEqual([]);
    });

    test("depois de 30 dias não aparece na lixeira nem pode ser restaurado", async () => {
        const { group, cookie } = await groupWithAdmin({ deleted: true });
        await database.query({
            text: "UPDATE groups SET deleted_at = now() - interval '31 days' WHERE id = $1;",
            values: [group.id],
        });

        expect((await call("GET", "/api/v1/trash", { cookie })).body).toEqual([]);
        expect((await call("POST", `/api/v1/groups/${group.id}/restore`, { cookie })).status).toBe(404);
    });

    test("grupo arquivado também pode ser excluído", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Velho", archived: true });
        const response = await call("DELETE", `/api/v1/groups/${group.id}`, { cookie, body: { confirm_name: "Velho" } });
        expect(response.status).toBe(200);
    });

    test("restaurar grupo que não está na lixeira responde 404", async () => {
        const { group, cookie } = await groupWithAdmin();
        expect((await call("POST", `/api/v1/groups/${group.id}/restore`, { cookie })).status).toBe(404);
        expect((await call("POST", "/api/v1/groups/nao-e-uuid/restore", { cookie })).status).toBe(404);
    });
});
