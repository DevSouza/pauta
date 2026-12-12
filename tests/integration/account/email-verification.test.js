import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login, newSignup } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

async function signupAndGetToken(data = newSignup()) {
    const cursor = await orchestrator.mailCursor(data.email);
    await call("/api/v1/users", { method: "POST", body: data });
    const message = await orchestrator.getLastEmail(data.email, { after: cursor });
    return { data, token: orchestrator.extractTokenFromLink(orchestrator.extractLink(message.text, "/confirmar-email/")) };
}

describe("confirmação de e-mail", () => {
    test("login antes de confirmar responde 403 EmailNotVerifiedError, sem sessão", async () => {
        const { data } = await signupAndGetToken();
        const response = await login(data.email, data.password);

        expect(response.status).toBe(403);
        expect(response.body.name).toBe("EmailNotVerifiedError");
        expect(response.cookie).toBeNull();
    });

    test("o link confirma o e-mail uma única vez", async () => {
        const { data, token } = await signupAndGetToken();

        const first = await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" });
        expect(first.status).toBe(200);
        expect(first.body).toEqual({ type: "verify_email", email: data.email, email_verified: true });

        const second = await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" });
        expect(second.status).toBe(404);
        expect(second.body.message).toBe("Este link é inválido ou expirou.");

        expect((await login(data.username, data.password)).status).toBe(201);
    });

    test("token expirado ou desconhecido responde 404", async () => {
        const { data, token } = await signupAndGetToken();
        await database.query({
            text: "UPDATE auth_tokens SET expires_at = now() - interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1);",
            values: [data.email],
        });

        expect((await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" })).status).toBe(404);
        expect((await call("/api/v1/email-verifications/nao-existe-mas-tem-tamanho-suficiente", { method: "PATCH" })).status).toBe(404);
        expect((await call("/api/v1/email-verifications/x", { method: "PATCH" })).status).toBe(404);
    });

    test("reenviar: mesma resposta exista ou não a conta; só a conta pendente recebe e-mail", async () => {
        const { data } = await signupAndGetToken();
        const cursor = await orchestrator.mailCursor(data.email);

        const pending = await call("/api/v1/email-verifications", { method: "POST", body: { login: data.username } });
        const unknown = await call("/api/v1/email-verifications", { method: "POST", body: { email: orchestrator.uniqueEmail() } });

        expect(pending.status).toBe(200);
        expect(unknown.status).toBe(200);
        expect(pending.body).toEqual(unknown.body);

        const message = await orchestrator.getLastEmail(data.email, { after: cursor });
        expect(message.subject).toBe("Confirme seu e-mail no Pauta");
    });

    test("reenviar sem informar nada responde 400", async () => {
        expect((await call("/api/v1/email-verifications", { method: "POST", body: {} })).status).toBe(400);
    });
});
