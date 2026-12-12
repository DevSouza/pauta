import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
});

describe("GET /api/v1/status", () => {
    test("devolve a saúde do banco", async () => {
        const response = await fetch(`${orchestrator.BASE_URL}/api/v1/status`);
        expect(response.status).toBe(200);

        const body = await response.json();
        expect(new Date(body.updated_at).toISOString()).toBe(body.updated_at);
        expect(body.dependencies.database.version).toMatch(/^17\./);
        expect(body.dependencies.database.max_connections).toBeGreaterThan(0);
        expect(body.dependencies.database.opened_connections).toBeGreaterThanOrEqual(1);
    });
});
