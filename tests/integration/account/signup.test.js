import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import { call, login, newSignup } from "./helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("POST /api/v1/users (cadastro)", () => {
    test("cria a conta sem e-mail confirmado e envia o link de confirmação", async () => {
        const data = newSignup({ email: orchestrator.uniqueEmail("Ana.MAIUSC") });
        const cursor = await orchestrator.mailCursor(data.email);

        const response = await call("/api/v1/users", { method: "POST", body: data });

        expect(response.status).toBe(201);
        expect(response.body.email).toBe(data.email.toLowerCase());
        expect(response.body).not.toHaveProperty("id");
        expect(JSON.stringify(response.body)).not.toContain("password");

        const row = (await database.query({ text: "SELECT * FROM users WHERE lower(email) = $1;", values: [data.email.toLowerCase()] })).rows[0];
        expect(row.email).toBe(data.email.toLowerCase());
        expect(row.email_verified_at).toBeNull();
        expect(row.password_hash).toMatch(/^\$argon2id\$/);

        const message = await orchestrator.getLastEmail(data.email.toLowerCase(), { after: cursor });
        expect(message.subject).toBe("Confirme seu e-mail no Pauta");
        expect(orchestrator.extractLink(message.text, "/confirmar-email/")).toContain(orchestrator.BASE_URL);
    });

    test("propaga um `next` seguro no link de confirmação e descarta um externo", async () => {
        const safe = newSignup({ next: "/convites/abc" });
        let cursor = await orchestrator.mailCursor(safe.email);
        await call("/api/v1/users", { method: "POST", body: safe });
        let link = orchestrator.extractLink((await orchestrator.getLastEmail(safe.email, { after: cursor })).text, "/confirmar-email/");
        expect(new URL(link).searchParams.get("next")).toBe("/convites/abc");

        const unsafe = newSignup({ next: "//malicioso.example/x" });
        cursor = await orchestrator.mailCursor(unsafe.email);
        await call("/api/v1/users", { method: "POST", body: unsafe });
        link = orchestrator.extractLink((await orchestrator.getLastEmail(unsafe.email, { after: cursor })).text, "/confirmar-email/");
        expect(new URL(link).searchParams.has("next")).toBe(false);
    });

    test("valida os campos", async () => {
        const cases = [{ username: "a" }, { username: "com espaço" }, { email: "sem-arroba" }, { name: "   " }, { password: "curta" }];
        for (const override of cases) {
            const response = await call("/api/v1/users", { method: "POST", body: newSignup(override) });
            expect(response.status).toBe(400);
            expect(response.body.name).toBe("ValidationError");
        }
    });

    test("username em uso é informado (é público); maiúsculas não importam", async () => {
        const existing = await orchestrator.createUser();
        const response = await call("/api/v1/users", { method: "POST", body: newSignup({ username: existing.username.toUpperCase() }) });

        expect(response.status).toBe(400);
        expect(response.body.message).toBe("Este username já está em uso.");
    });

    test("e-mail de conta confirmada: mesma resposta de sucesso, nenhuma conta criada e aviso para o dono", async () => {
        const existing = await orchestrator.createUser();
        const cursor = await orchestrator.mailCursor(existing.email);
        const data = newSignup({ email: existing.email.toUpperCase() });

        const response = await call("/api/v1/users", { method: "POST", body: data });

        expect(response.status).toBe(201);
        expect(response.body.email).toBe(existing.email);
        const count = (await database.query({ text: "SELECT count(*)::int AS n FROM users WHERE lower(email) = $1;", values: [existing.email] }))
            .rows[0].n;
        expect(count).toBe(1);

        const message = await orchestrator.getLastEmail(existing.email, { after: cursor });
        expect(message.subject).toBe("Você já tem uma conta no Pauta");
    });

    test("conta nunca confirmada é substituída pelo novo cadastro (a senha antiga deixa de valer)", async () => {
        const squatter = newSignup({ password: "senha-do-intruso-1" });
        await call("/api/v1/users", { method: "POST", body: squatter });

        const owner = newSignup({ email: squatter.email, username: orchestrator.uniqueUsername("dono"), password: "senha-do-dono-123" });
        const cursor = await orchestrator.mailCursor(owner.email);
        const response = await call("/api/v1/users", { method: "POST", body: owner });
        expect(response.status).toBe(201);

        const rows = (await database.query({ text: "SELECT username FROM users WHERE lower(email) = $1;", values: [squatter.email] })).rows;
        expect(rows).toEqual([{ username: owner.username }]);

        const token = orchestrator.extractTokenFromLink(
            orchestrator.extractLink((await orchestrator.getLastEmail(owner.email, { after: cursor })).text, "/confirmar-email/"),
        );
        expect((await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" })).status).toBe(200);

        expect((await login(squatter.email, squatter.password)).status).toBe(401);
        expect((await login(owner.email, owner.password)).status).toBe(201);
    });

    test("JSON inválido vira 400", async () => {
        const response = await fetch(`${orchestrator.BASE_URL}/api/v1/users`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-real-ip": orchestrator.uniqueIp() },
            body: "{nao-e-json",
        });
        expect(response.status).toBe(400);
    });

    test("rate limit por IP", async () => {
        const ip = orchestrator.uniqueIp();
        const statuses = [];
        for (let attempt = 0; attempt < 11; attempt++) {
            statuses.push((await call("/api/v1/users", { method: "POST", body: newSignup({ username: "x" }), ip })).status);
        }
        expect(statuses.slice(0, 10).every((status) => status === 400)).toBe(true);
        expect(statuses[10]).toBe(429);
    });
});
