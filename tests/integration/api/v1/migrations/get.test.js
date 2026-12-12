import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
});

describe("GET /api/v1/migrations", () => {
    test("lista as migrations pendentes sem executá-las", async () => {
        const response = await fetch(`${orchestrator.BASE_URL}/api/v1/migrations`);
        expect(response.status).toBe(200);

        const body = await response.json();
        expect(Array.isArray(body)).toBe(true);
        expect(body.length).toBeGreaterThanOrEqual(9);
        expect(body.map((migration) => migration.name)).toContain("1797040000000_create-users");

        // Continuam pendentes: nada foi executado.
        const again = await (await fetch(`${orchestrator.BASE_URL}/api/v1/migrations`)).json();
        expect(again.length).toBe(body.length);
    });
});
