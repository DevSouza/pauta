import { NotFoundError, ValidationError } from "infra/errors.js";
import user from "models/user.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("models/user", () => {
    test("create normaliza o e-mail, guarda o hash e deixa o e-mail não confirmado", async () => {
        const email = orchestrator.uniqueEmail().toUpperCase();
        const created = await user.create({ username: orchestrator.uniqueUsername(), email, name: "  Ana  ", password: "senha-segura" });

        expect(created.email).toBe(email.toLowerCase());
        expect(created.name).toBe("Ana");
        expect(created.password_hash).toMatch(/^\$argon2id\$/);
        expect(created.email_verified_at).toBeNull();
        expect(user.toPrivateJSON(created)).toEqual({
            id: created.id,
            username: created.username,
            name: "Ana",
            email: email.toLowerCase(),
            email_verified_at: null,
            created_at: created.created_at,
        });
    });

    test("e-mail e username são únicos sem diferenciar maiúsculas", async () => {
        const existing = await orchestrator.createUser();
        await expect(
            user.create({ username: orchestrator.uniqueUsername(), email: existing.email.toUpperCase(), name: "B", password: "senha-segura" }),
        ).rejects.toThrow("Este e-mail já está em uso.");
        await expect(
            user.create({ username: existing.username.toUpperCase(), email: orchestrator.uniqueEmail(), name: "B", password: "senha-segura" }),
        ).rejects.toThrow("Este username já está em uso.");
    });

    test("conta desativada ainda reserva e-mail e username; anonimizada libera", async () => {
        const deactivated = await orchestrator.createUser({ deleted: true });
        await expect(
            user.create({ username: deactivated.username, email: orchestrator.uniqueEmail(), name: "C", password: "senha-segura" }),
        ).rejects.toBeInstanceOf(ValidationError);

        const anonymized = await orchestrator.createUser({ anonymized: true });
        expect(anonymized.email).toBeNull();
        const reused = await user.create({
            username: orchestrator.uniqueUsername(),
            email: orchestrator.uniqueEmail(),
            name: "D",
            password: "senha-segura",
        });
        expect(reused.id).toBeDefined();
    });

    test("valida formato de username, e-mail, nome e senha", async () => {
        const base = { username: orchestrator.uniqueUsername(), email: orchestrator.uniqueEmail(), name: "E", password: "senha-segura" };
        await expect(user.create({ ...base, username: "a b" })).rejects.toBeInstanceOf(ValidationError);
        await expect(user.create({ ...base, email: "sem-arroba" })).rejects.toBeInstanceOf(ValidationError);
        await expect(user.create({ ...base, name: "   " })).rejects.toBeInstanceOf(ValidationError);
        await expect(user.create({ ...base, password: "curta" })).rejects.toBeInstanceOf(ValidationError);
    });

    test("findOneByLogin aceita e-mail ou username", async () => {
        const existing = await orchestrator.createUser();
        expect((await user.findOneByLogin(existing.email.toUpperCase())).id).toBe(existing.id);
        expect((await user.findOneByLogin(existing.username.toUpperCase())).id).toBe(existing.id);
        expect(await user.findOneByLogin("ninguem@exemplo.test")).toBeNull();
    });

    test("findOneById lança NotFoundError para id inexistente ou inválido", async () => {
        await expect(user.findOneById("nao-e-uuid")).rejects.toBeInstanceOf(NotFoundError);
        await expect(user.findOneById("00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
    });

    test("toPublicJSON esconde e-mail e trata contas desativadas e anonimizadas", async () => {
        const active = await orchestrator.createUser({ name: "Ativa" });
        expect(user.toPublicJSON(active)).toEqual({ id: active.id, username: active.username, name: "Ativa", deactivated: false, removed: false });

        const deactivated = await orchestrator.createUser({ deleted: true });
        expect(user.toPublicJSON(deactivated).deactivated).toBe(true);

        const anonymized = await orchestrator.createUser({ anonymized: true });
        expect(user.toPublicJSON(anonymized)).toEqual({
            id: anonymized.id,
            username: null,
            name: "Usuário removido",
            deactivated: true,
            removed: true,
        });
    });
});
