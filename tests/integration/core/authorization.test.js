import { ForbiddenError, NotFoundError } from "infra/errors.js";
import authorization, { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("models/authorization", () => {
    test("hasMinRole segue Leitor < Comentarista < Escritor < Administrador", () => {
        expect(authorization.hasMinRole("admin", "writer")).toBe(true);
        expect(authorization.hasMinRole("writer", "writer")).toBe(true);
        expect(authorization.hasMinRole("commenter", "writer")).toBe(false);
        expect(authorization.hasMinRole("inexistente", "reader")).toBe(false);
    });

    test("membro ativo recebe { group, membership }", async () => {
        const owner = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: owner.id, name: "Financeiro" });

        const access = await authorization.requireGroupAccess(owner.id, group.id, { minRole: ROLES.ADMIN });
        expect(access.group).toMatchObject({ id: group.id, name: "Financeiro" });
        expect(access.membership).toMatchObject({ group_id: group.id, user_id: owner.id, role: "admin" });
    });

    test("não-membro, membro suspenso, ex-membro, grupo na lixeira e id inválido recebem 404", async () => {
        const owner = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: owner.id });
        const outsider = await orchestrator.createUser();
        const suspended = await orchestrator.createUser();
        const former = await orchestrator.createUser();
        await orchestrator.addMember(group.id, suspended.id, ROLES.WRITER, { suspended: true });
        await orchestrator.addMember(group.id, former.id, ROLES.WRITER, { left: true });
        const trashed = await orchestrator.createGroup({ ownerId: owner.id, deleted: true });

        for (const [userId, groupId] of [
            [outsider.id, group.id],
            [suspended.id, group.id],
            [former.id, group.id],
            [owner.id, trashed.id],
            [owner.id, "nao-e-uuid"],
        ]) {
            await expect(authorization.requireGroupAccess(userId, groupId, { allowArchived: true })).rejects.toBeInstanceOf(NotFoundError);
        }
    });

    test("papel abaixo do mínimo recebe 403", async () => {
        const owner = await orchestrator.createUser();
        const reader = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: owner.id });
        await orchestrator.addMember(group.id, reader.id, ROLES.READER);

        await expect(authorization.requireGroupAccess(reader.id, group.id)).resolves.toBeDefined();
        await expect(authorization.requireGroupAccess(reader.id, group.id, { minRole: ROLES.COMMENTER })).rejects.toBeInstanceOf(ForbiddenError);
    });

    test("grupo arquivado: leitura com allowArchived, escrita bloqueada por padrão (inclusive para admin)", async () => {
        const owner = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: owner.id, archived: true });

        await expect(authorization.requireGroupAccess(owner.id, group.id, { allowArchived: true })).resolves.toBeDefined();
        await expect(authorization.requireGroupAccess(owner.id, group.id, { minRole: ROLES.ADMIN })).rejects.toThrow("arquivado");
    });
});
