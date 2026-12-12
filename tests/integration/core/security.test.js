import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

function createGroup(cookie, headers = {}) {
    return fetch(`${orchestrator.BASE_URL}/api/v1/groups`, {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ name: "Grupo de segurança" }),
    });
}

describe("CSRF: Origin em requisições que alteram dados", () => {
    test("origem de outro site é recusada com 403 e nada é criado", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();

        const response = await createGroup(cookie, { origin: "https://malicioso.example" });
        expect(response.status).toBe(403);
        expect((await response.json()).name).toBe("ForbiddenError");

        const list = await fetch(`${orchestrator.BASE_URL}/api/v1/groups`, { headers: { cookie } });
        expect(await list.json()).toEqual([]);
    });

    test('Origin "null" (sandbox) também é recusada', async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        expect((await createGroup(cookie, { origin: "null" })).status).toBe(403);
    });

    test("a própria origem do app e chamadas sem Origin passam", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        expect((await createGroup(cookie, { origin: new URL(orchestrator.BASE_URL).origin })).status).toBe(201);
        expect((await createGroup(cookie)).status).toBe(201);
    });

    test("leituras (GET) não são afetadas pelo Origin", async () => {
        const { cookie } = await orchestrator.createAuthenticatedUser();
        const response = await fetch(`${orchestrator.BASE_URL}/api/v1/groups`, {
            headers: { cookie, origin: "https://malicioso.example" },
        });
        expect(response.status).toBe(200);
    });
});

describe("headers de segurança", () => {
    test("páginas e API mandam os headers anti-clickjacking, nosniff e referrer", async () => {
        for (const path of ["/", "/api/v1/status"]) {
            const response = await fetch(`${orchestrator.BASE_URL}${path}`);
            expect(response.headers.get("x-frame-options")).toBe("DENY");
            expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
            expect(response.headers.get("x-content-type-options")).toBe("nosniff");
            expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
            expect(response.headers.get("x-powered-by")).toBeNull();
        }
    });
});

describe("IP do cliente (rate limit)", () => {
    const request = new Request("http://localhost/", { headers: { "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1, 10.0.0.1" } });
    const saved = { VERCEL: process.env.VERCEL, TRUST_PROXY_HEADERS: process.env.TRUST_PROXY_HEADERS };

    afterEach(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });

    test("fora da Vercel e sem TRUST_PROXY_HEADERS, headers de IP do cliente são ignorados", async () => {
        const { getClientIp } = await import("infra/validation.js");
        delete process.env.VERCEL;
        delete process.env.TRUST_PROXY_HEADERS;
        expect(getClientIp(request)).toBe("unknown");
    });

    test("na Vercel (ou com TRUST_PROXY_HEADERS=true) usa x-real-ip", async () => {
        const { getClientIp } = await import("infra/validation.js");
        delete process.env.TRUST_PROXY_HEADERS;
        process.env.VERCEL = "1";
        expect(getClientIp(request)).toBe("203.0.113.7");

        delete process.env.VERCEL;
        process.env.TRUST_PROXY_HEADERS = "true";
        expect(getClientIp(request)).toBe("203.0.113.7");
    });
});
