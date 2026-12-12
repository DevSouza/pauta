import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("GET/PATCH /api/v1/user", () => {
    test("GET devolve só o formato fixo (sem hash nem estados internos)", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();
        const response = await call("/api/v1/user", { cookie });

        expect(response.status).toBe(200);
        expect(Object.keys(response.body).sort()).toEqual(["created_at", "email", "email_verified_at", "id", "name", "username"]);
        expect(response.body.id).toBe(user.id);
    });

    test("altera nome e username", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        const newUsername = orchestrator.uniqueUsername("novo");

        const response = await call("/api/v1/user", { method: "PATCH", cookie, body: { name: "  Nome Novo  ", username: newUsername } });
        expect(response.status).toBe(200);
        expect(response.body.name).toBe("Nome Novo");
        expect(response.body.username).toBe(newUsername);
        expect(response.body.pending_email).toBeNull();
    });

    test("username de outra pessoa ou inválido responde 400", async () => {
        const other = await orchestrator.createUser();
        const { cookie } = await orchestrator.createAuthenticatedUser();

        const taken = await call("/api/v1/user", { method: "PATCH", cookie, body: { username: other.username.toUpperCase() } });
        expect(taken.status).toBe(400);
        expect(taken.body.message).toBe("Este username já está em uso.");

        expect((await call("/api/v1/user", { method: "PATCH", cookie, body: { username: "x" } })).status).toBe(400);
        expect((await call("/api/v1/user", { method: "PATCH", cookie, body: { name: "" } })).status).toBe(400);
    });

    test("sem sessão responde 401", async () => {
        expect((await call("/api/v1/user", { method: "PATCH", body: { name: "X" } })).status).toBe(401);
    });
});

describe("troca de e-mail", () => {
    test("exige a senha atual", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        const response = await call("/api/v1/user", { method: "PATCH", cookie, body: { email: orchestrator.uniqueEmail() } });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Senha atual incorreta.");
    });

    test("só troca depois de confirmar o novo endereço; o antigo recebe aviso", async () => {
        const { user, cookie } = await orchestrator.createAuthenticatedUser();
        const newEmail = orchestrator.uniqueEmail("novo");
        const cursor = await orchestrator.mailCursor(user.email, newEmail);

        const response = await call("/api/v1/user", { method: "PATCH", cookie, body: { email: newEmail.toUpperCase(), password: user.password } });
        expect(response.status).toBe(200);
        expect(response.body.email).toBe(user.email);
        expect(response.body.pending_email).toBe(newEmail);

        const notice = await orchestrator.getLastEmail(user.email, { after: cursor });
        expect(notice.subject).toBe("Pedido de troca de e-mail no Pauta");

        const confirmation = await orchestrator.getLastEmail(newEmail, { after: cursor });
        const token = orchestrator.extractTokenFromLink(orchestrator.extractLink(confirmation.text, "/confirmar-email/"));

        const confirmed = await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" });
        expect(confirmed.status).toBe(200);
        expect(confirmed.body).toEqual({ type: "change_email", email: newEmail, email_verified: true });

        const me = await call("/api/v1/user", { cookie });
        expect(me.body.email).toBe(newEmail);
        expect((await login(newEmail, user.password)).status).toBe(201);
        expect((await login(user.email, user.password)).status).toBe(401);
    });

    test("e-mail de outra conta responde 400; corrida até a confirmação também é barrada", async () => {
        const other = await orchestrator.createUser();
        const { user, cookie } = await orchestrator.createAuthenticatedUser();

        const taken = await call("/api/v1/user", { method: "PATCH", cookie, body: { email: other.email, password: user.password } });
        expect(taken.status).toBe(400);

        const wanted = orchestrator.uniqueEmail("disputado");
        const cursor = await orchestrator.mailCursor(wanted);
        await call("/api/v1/user", { method: "PATCH", cookie, body: { email: wanted, password: user.password } });
        const token = orchestrator.extractTokenFromLink(
            orchestrator.extractLink((await orchestrator.getLastEmail(wanted, { after: cursor })).text, "/confirmar-email/"),
        );

        await orchestrator.createUser({ email: wanted });
        const confirmed = await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" });
        expect(confirmed.status).toBe(400);

        const stored = (await database.query({ text: "SELECT email FROM users WHERE id = $1;", values: [user.id] })).rows[0];
        expect(stored.email).toBe(user.email);
    });
});
