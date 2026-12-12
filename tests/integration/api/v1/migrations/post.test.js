import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
});

describe("POST /api/v1/migrations", () => {
    test("executa as pendentes na primeira vez (201) e não faz nada na segunda (200)", async () => {
        const first = await fetch(`${orchestrator.BASE_URL}/api/v1/migrations`, { method: "POST" });
        expect(first.status).toBe(201);
        expect((await first.json()).length).toBeGreaterThanOrEqual(8);

        const second = await fetch(`${orchestrator.BASE_URL}/api/v1/migrations`, { method: "POST" });
        expect(second.status).toBe(200);
        expect(await second.json()).toEqual([]);
    });

    test("cria todas as tabelas do MVP", async () => {
        const result = await database.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;");
        expect(result.rows.map((row) => row.table_name)).toEqual(
            expect.arrayContaining(["auth_tokens", "groups", "invitations", "memberships", "posts", "rate_limits", "sessions", "users"]),
        );
    });

    test("discussões e comentários ficam numa tabela só (posts)", async () => {
        const result = await database.query(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('discussions', 'comments');",
        );
        expect(result.rows).toEqual([]);
    });

    test("métodos não suportados recebem 405", async () => {
        const response = await fetch(`${orchestrator.BASE_URL}/api/v1/migrations`, { method: "DELETE" });
        expect(response.status).toBe(405);
    });
});
