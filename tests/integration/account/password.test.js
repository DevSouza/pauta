import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("PATCH /api/v1/user/password (trocar senha logado)", () => {
    test("pede a senha atual, troca e encerra só as outras sessões", async () => {
        const created = await orchestrator.createUser();
        const current = await login(created.email, created.password);
        const other = await login(created.email, created.password);

        const wrong = await call("/api/v1/user/password", {
            method: "PATCH",
            cookie: current.cookie,
            body: { current_password: "errada-errada-1", new_password: "nova-senha-forte-1" },
        });
        expect(wrong.status).toBe(400);

        const cursor = await orchestrator.mailCursor(created.email);
        const response = await call("/api/v1/user/password", {
            method: "PATCH",
            cookie: current.cookie,
            body: { current_password: created.password, new_password: "nova-senha-forte-1" },
        });
        expect(response.status).toBe(200);

        expect((await call("/api/v1/user", { cookie: current.cookie })).status).toBe(200);
        expect((await call("/api/v1/user", { cookie: other.cookie })).status).toBe(401);
        expect((await login(created.email, created.password)).status).toBe(401);
        expect((await login(created.email, "nova-senha-forte-1")).status).toBe(201);
        expect((await orchestrator.getLastEmail(created.email, { after: cursor })).subject).toBe("Sua senha do Pauta foi alterada");
    });

    test("nova senha inválida responde 400", async () => {
        const created = await orchestrator.createUser();
        const { cookie } = await login(created.email, created.password);
        const response = await call("/api/v1/user/password", {
            method: "PATCH",
            cookie,
            body: { current_password: created.password, new_password: "curta" },
        });
        expect(response.status).toBe(400);
    });

    test("tentativas da senha atual têm limite", async () => {
        const created = await orchestrator.createUser();
        const { cookie } = await login(created.email, created.password);
        const statuses = [];
        for (let attempt = 0; attempt < 11; attempt++) {
            const response = await call("/api/v1/user/password", {
                method: "PATCH",
                cookie,
                body: { current_password: "errada-errada-1", new_password: "nova-senha-forte-1" },
            });
            statuses.push(response.status);
        }
        expect(statuses.slice(0, 10).every((status) => status === 400)).toBe(true);
        expect(statuses[10]).toBe(429);
    });
});

describe("recuperação de senha", () => {
    async function requestReset(emailAddress) {
        const cursor = await orchestrator.mailCursor(emailAddress);
        const response = await call("/api/v1/password-resets", { method: "POST", body: { email: emailAddress } });
        return { response, cursor };
    }

    test("resposta igual exista ou não a conta", async () => {
        const created = await orchestrator.createUser();
        const existing = await requestReset(created.email);
        const unknown = await requestReset(orchestrator.uniqueEmail());

        expect(existing.response.status).toBe(200);
        expect(unknown.response.status).toBe(200);
        expect(existing.response.body).toEqual(unknown.response.body);
        expect((await orchestrator.getLastEmail(created.email, { after: existing.cursor })).subject).toBe("Crie uma nova senha no Pauta");
    });

    test("o link troca a senha uma vez, encerra todas as sessões e invalida links anteriores", async () => {
        const created = await orchestrator.createUser();
        const session = await login(created.email, created.password);

        const first = await requestReset(created.email);
        const oldToken = orchestrator.extractTokenFromLink(
            orchestrator.extractLink((await orchestrator.getLastEmail(created.email, { after: first.cursor })).text, "/redefinir-senha/"),
        );
        const second = await requestReset(created.email);
        // Espera o segundo e-mail chegar: "o último e-mail" pode ainda ser o primeiro por alguns instantes.
        let token = oldToken;
        for (let attempt = 0; attempt < 40 && token === oldToken; attempt++) {
            const message = await orchestrator.getLastEmail(created.email, { after: second.cursor });
            token = orchestrator.extractTokenFromLink(orchestrator.extractLink(message.text, "/redefinir-senha/"));
            if (token === oldToken) await new Promise((resolve) => setTimeout(resolve, 250));
        }
        expect(token).not.toBe(oldToken);

        const invalid = await call(`/api/v1/password-resets/${token}`, { method: "PATCH", body: { password: "curta" } });
        expect(invalid.status).toBe(400);

        const response = await call(`/api/v1/password-resets/${token}`, { method: "PATCH", body: { password: "senha-recuperada-1" } });
        expect(response.status).toBe(200);

        expect((await call("/api/v1/user", { cookie: session.cookie })).status).toBe(401);
        expect((await login(created.email, "senha-recuperada-1")).status).toBe(201);

        expect((await call(`/api/v1/password-resets/${token}`, { method: "PATCH", body: { password: "outra-senha-123" } })).status).toBe(404);
        expect((await call(`/api/v1/password-resets/${oldToken}`, { method: "PATCH", body: { password: "outra-senha-123" } })).status).toBe(404);
    });

    test("link expirado responde 404", async () => {
        const created = await orchestrator.createUser();
        const { cursor } = await requestReset(created.email);
        const token = orchestrator.extractTokenFromLink(
            orchestrator.extractLink((await orchestrator.getLastEmail(created.email, { after: cursor })).text, "/redefinir-senha/"),
        );
        await database.query({ text: "UPDATE auth_tokens SET expires_at = now() - interval '1 second' WHERE user_id = $1;", values: [created.id] });

        expect((await call(`/api/v1/password-resets/${token}`, { method: "PATCH", body: { password: "senha-recuperada-1" } })).status).toBe(404);
    });

    test("recuperar a senha confirma o e-mail de uma conta pendente", async () => {
        const pending = await orchestrator.createUser({ emailVerified: false });
        const { cursor } = await requestReset(pending.email);
        const token = orchestrator.extractTokenFromLink(
            orchestrator.extractLink((await orchestrator.getLastEmail(pending.email, { after: cursor })).text, "/redefinir-senha/"),
        );
        await call(`/api/v1/password-resets/${token}`, { method: "PATCH", body: { password: "senha-recuperada-1" } });

        expect((await login(pending.email, "senha-recuperada-1")).status).toBe(201);
    });

    test("rate limit por e-mail", async () => {
        const target = orchestrator.uniqueEmail();
        const statuses = [];
        for (let attempt = 0; attempt < 6; attempt++) {
            statuses.push((await call("/api/v1/password-resets", { method: "POST", body: { email: target } })).status);
        }
        expect(statuses.slice(0, 5).every((status) => status === 200)).toBe(true);
        expect(statuses[5]).toBe(429);
    });
});
