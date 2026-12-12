import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
});

async function get(path, headers = {}) {
    return fetch(`${orchestrator.BASE_URL}${path}`, { redirect: "manual", headers });
}

describe("proxy.js (páginas que exigem login)", () => {
    test.each(["/grupos", "/grupos/abc/membros", "/conta", "/conta/seguranca", "/lixeira", "/convites"])(
        "%s sem cookie redireciona para /entrar com ?next",
        async (path) => {
            const response = await get(`${path}?aba=1`);
            expect([302, 303, 307, 308]).toContain(response.status);

            const location = new URL(response.headers.get("location"), orchestrator.BASE_URL);
            expect(location.pathname).toBe("/entrar");
            expect(location.searchParams.get("next")).toBe(`${path}?aba=1`);
        },
    );

    test("/convites/[token] não exige login", async () => {
        const response = await get("/convites/um-token-qualquer");
        expect(response.headers.get("location") ?? "").not.toContain("/entrar");
    });

    test("com cookie de sessão, a requisição segue", async () => {
        const response = await get("/grupos", { cookie: "pauta_session=qualquer" });
        expect(response.headers.get("location") ?? "").not.toContain("/entrar");
    });

    test("páginas públicas e a API não passam pelo proxy", async () => {
        expect((await get("/")).status).toBe(200);
        expect((await get("/api/v1/status")).status).toBe(200);
    });
});
