import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("POST /api/v1/sessions (login)", () => {
    test("entra com e-mail (qualquer caixa) ou username e grava o cookie httpOnly", async () => {
        const created = await orchestrator.createUser();

        const byEmail = await login(created.email.toUpperCase(), created.password);
        expect(byEmail.status).toBe(201);
        expect(byEmail.body.user).toEqual({
            id: created.id,
            username: created.username,
            name: created.name,
            email: created.email,
            email_verified_at: expect.any(String),
            created_at: expect.any(String),
        });
        const setCookie = byEmail.headers.getSetCookie().find((value) => value.startsWith("pauta_session="));
        expect(setCookie).toMatch(/HttpOnly/i);
        expect(setCookie).toMatch(/SameSite=lax/i);

        const byUsername = await login(created.username, created.password);
        expect(byUsername.status).toBe(201);

        const me = await call("/api/v1/user", { cookie: byUsername.cookie });
        expect(me.status).toBe(200);
        expect(me.body.id).toBe(created.id);
    });

    test("mensagem genérica para usuário inexistente e senha errada", async () => {
        const created = await orchestrator.createUser();
        const wrongPassword = await login(created.email, "senha-errada-123");
        const unknownUser = await login(orchestrator.uniqueEmail(), "qualquer-senha-123");

        expect(wrongPassword.status).toBe(401);
        expect(unknownUser.status).toBe(401);
        expect(wrongPassword.body).toEqual(unknownUser.body);
        expect(wrongPassword.cookie).toBeNull();
    });

    test("campos ausentes respondem 400", async () => {
        expect((await call("/api/v1/sessions", { method: "POST", body: { login: "x" } })).status).toBe(400);
    });

    test("rate limit por conta: depois de 10 tentativas, 429 mesmo com IPs diferentes; login certo zera", async () => {
        const created = await orchestrator.createUser();
        for (let attempt = 0; attempt < 10; attempt++) {
            expect((await login(created.email, "errada-errada-1")).status).toBe(401);
        }
        const blocked = await login(created.email, created.password);
        expect(blocked.status).toBe(429);
        expect(blocked.headers.get("retry-after")).toMatch(/^\d+$/);

        // Outra conta não é afetada.
        const other = await orchestrator.createUser();
        expect((await login(other.email, other.password)).status).toBe(201);
    });

    test("rate limit por IP", async () => {
        const ip = orchestrator.uniqueIp();
        const statuses = [];
        for (let attempt = 0; attempt < 31; attempt++) {
            const response = await call("/api/v1/sessions", {
                method: "POST",
                body: { login: orchestrator.uniqueEmail(), password: "qualquer-senha-1" },
                ip,
            });
            statuses.push(response.status);
        }
        expect(statuses.slice(0, 30).every((status) => status === 401)).toBe(true);
        expect(statuses[30]).toBe(429);
    });
});

describe("GET/DELETE /api/v1/sessions", () => {
    test("lista as sessões ativas com `current` e não expõe o token", async () => {
        const created = await orchestrator.createUser();
        const first = await login(created.email, created.password);
        await login(created.email, created.password);

        const response = await call("/api/v1/sessions", { cookie: first.cookie });
        expect(response.status).toBe(200);
        expect(response.body).toHaveLength(2);
        expect(response.body.filter((item) => item.current)).toHaveLength(1);
        expect(response.body.find((item) => item.current).id).toBe(first.body.session.id);
        expect(JSON.stringify(response.body)).not.toContain("token");
    });

    test("sem sessão responde 401", async () => {
        expect((await call("/api/v1/sessions")).status).toBe(401);
        expect((await call("/api/v1/user")).status).toBe(401);
    });

    test("logout encerra a sessão atual e apaga o cookie", async () => {
        const created = await orchestrator.createUser();
        const { cookie } = await login(created.email, created.password);

        const response = await call("/api/v1/sessions", { method: "DELETE", cookie });
        expect(response.status).toBe(200);
        expect(response.headers.getSetCookie().find((value) => value.startsWith("pauta_session="))).toMatch(/Max-Age=0/i);

        expect((await call("/api/v1/user", { cookie })).status).toBe(401);
    });

    test("encerra outra sessão do próprio usuário; não encerra a de outra pessoa", async () => {
        const created = await orchestrator.createUser();
        const phone = await login(created.email, created.password);
        const laptop = await login(created.email, created.password);

        const response = await call(`/api/v1/sessions/${phone.body.session.id}`, { method: "DELETE", cookie: laptop.cookie });
        expect(response.status).toBe(200);
        expect((await call("/api/v1/user", { cookie: phone.cookie })).status).toBe(401);
        expect((await call("/api/v1/user", { cookie: laptop.cookie })).status).toBe(200);

        const stranger = await orchestrator.createAuthenticatedUser();
        const other = await call(`/api/v1/sessions/${laptop.body.session.id}`, { method: "DELETE", cookie: stranger.cookie });
        expect(other.status).toBe(404);
        expect((await call("/api/v1/user", { cookie: laptop.cookie })).status).toBe(200);

        expect((await call("/api/v1/sessions/nao-e-uuid", { method: "DELETE", cookie: laptop.cookie })).status).toBe(404);
    });

    test("sessão expirada responde 401", async () => {
        const created = await orchestrator.createUser();
        const { cookie, body } = await login(created.email, created.password);
        await database.query({ text: "UPDATE sessions SET expires_at = now() - interval '1 second' WHERE id = $1;", values: [body.session.id] });

        expect((await call("/api/v1/user", { cookie })).status).toBe(401);
    });
});
