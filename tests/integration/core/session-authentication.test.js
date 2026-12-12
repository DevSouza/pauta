import database from "infra/database.js";
import { UnauthorizedError } from "infra/errors.js";
import authentication from "models/authentication.js";
import session from "models/session.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

function requestWithCookie(cookie) {
    return new Request("http://localhost/qualquer", { headers: cookie ? { cookie } : {} });
}

describe("models/session", () => {
    test("guarda só o hash do token e expira em 30 dias", async () => {
        const created = await orchestrator.createUser();
        const newSession = await session.create(created.id, { ip: "10.0.0.1", userAgent: "teste" });

        const row = (await database.query({ text: "SELECT token_hash FROM sessions WHERE id = $1;", values: [newSession.id] })).rows[0];
        expect(row.token_hash).not.toBe(newSession.token);
        expect(row.token_hash).toHaveLength(64);

        const days = (new Date(newSession.expires_at) - Date.now()) / (24 * 60 * 60 * 1000);
        expect(days).toBeGreaterThan(29.9);
    });

    test("findOneValidByToken recusa token desconhecido, sessão expirada e conta desativada", async () => {
        await expect(session.findOneValidByToken("desconhecido")).rejects.toBeInstanceOf(UnauthorizedError);
        await expect(session.findOneValidByToken(null)).rejects.toBeInstanceOf(UnauthorizedError);

        const expiredUser = await orchestrator.createUser();
        const expired = await session.create(expiredUser.id);
        await database.query({ text: "UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1;", values: [expired.id] });
        await expect(session.findOneValidByToken(expired.token)).rejects.toBeInstanceOf(UnauthorizedError);

        const deactivatedUser = await orchestrator.createUser();
        const deactivatedSession = await session.create(deactivatedUser.id);
        await database.query({ text: "UPDATE users SET deleted_at = now() WHERE id = $1;", values: [deactivatedUser.id] });
        await expect(session.findOneValidByToken(deactivatedSession.token)).rejects.toBeInstanceOf(UnauthorizedError);
    });

    test("renewIfNeeded só renova depois de uma hora sem uso", async () => {
        const created = await orchestrator.createUser();
        const fresh = await session.create(created.id);
        expect((await session.renewIfNeeded(fresh)).renewed).toBe(false);

        await database.query({
            text: "UPDATE sessions SET last_used_at = now() - interval '2 hours', expires_at = now() + interval '1 day' WHERE id = $1;",
            values: [fresh.id],
        });
        const stale = await session.findOneValidByToken(fresh.token);
        const { session: renewed, renewed: wasRenewed } = await session.renewIfNeeded(stale);
        expect(wasRenewed).toBe(true);
        expect(new Date(renewed.expires_at) - Date.now()).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    });

    test("listar, revogar uma e revogar todas menos a atual", async () => {
        const created = await orchestrator.createUser();
        const first = await session.create(created.id);
        const second = await session.create(created.id);
        const third = await session.create(created.id);

        expect((await session.listActiveByUserId(created.id)).map((s) => s.id).sort()).toEqual([first.id, second.id, third.id].sort());

        expect(await session.revoke(first.id, created.id)).toBe(true);
        const other = await orchestrator.createUser();
        expect(await session.revoke(second.id, other.id)).toBe(false);

        expect(await session.revokeAllByUserId(created.id, { exceptSessionId: third.id })).toBe(1);
        const remaining = await session.listActiveByUserId(created.id);
        expect(remaining.map((s) => s.id)).toEqual([third.id]);
        expect(session.toJSON(remaining[0], { currentSessionId: third.id }).current).toBe(true);
    });
});

describe("models/authentication", () => {
    test("getAuthenticatedUser lê o cookie pauta_session", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();
        const currentUser = await authentication.getAuthenticatedUser(requestWithCookie(`outro=1; ${cookie}`));
        expect(currentUser.id).toBe(user.id);
    });

    test("getAuthenticatedUser sem cookie ou com cookie inválido lança UnauthorizedError", async () => {
        await expect(authentication.getAuthenticatedUser(requestWithCookie())).rejects.toBeInstanceOf(UnauthorizedError);
        await expect(authentication.getAuthenticatedUser(requestWithCookie("pauta_session=invalido"))).rejects.toBeInstanceOf(UnauthorizedError);
    });

    test("verifyCredentials aceita e-mail ou username e devolve inclusive conta desativada", async () => {
        const active = await orchestrator.createUser();
        expect((await authentication.verifyCredentials(active.email, active.password)).id).toBe(active.id);
        expect((await authentication.verifyCredentials(active.username, active.password)).id).toBe(active.id);

        const deactivated = await orchestrator.createUser({ deleted: true });
        const found = await authentication.verifyCredentials(deactivated.email, deactivated.password);
        expect(found.deleted_at).not.toBeNull();
    });

    test("verifyCredentials usa a mesma mensagem para senha errada e conta inexistente", async () => {
        const active = await orchestrator.createUser();
        const wrongPassword = authentication.verifyCredentials(active.email, "senha-errada").catch((error) => error);
        const unknown = authentication.verifyCredentials("ninguem@exemplo.test", "qualquer").catch((error) => error);
        const [first, second] = await Promise.all([wrongPassword, unknown]);
        expect(first).toBeInstanceOf(UnauthorizedError);
        expect(second).toBeInstanceOf(UnauthorizedError);
        expect(first.message).toBe(second.message);
    });
});
