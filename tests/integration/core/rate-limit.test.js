import { TooManyRequestsError } from "infra/errors.js";
import rateLimit from "models/rateLimit.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("models/rateLimit", () => {
    test("conta tentativas e lança 429 com Retry-After ao passar do limite", async () => {
        const key = `teste:${orchestrator.uniqueIp()}`;
        expect((await rateLimit.consume(key, { limit: 2, windowSeconds: 60 })).remaining).toBe(1);
        expect((await rateLimit.consume(key, { limit: 2, windowSeconds: 60 })).remaining).toBe(0);

        const error = await rateLimit.consume(key, { limit: 2, windowSeconds: 60 }).catch((e) => e);
        expect(error).toBeInstanceOf(TooManyRequestsError);
        expect(error.statusCode).toBe(429);
        expect(error.retryAfterSeconds).toBeGreaterThan(0);
        expect(error.retryAfterSeconds).toBeLessThanOrEqual(60);
    });

    test("chaves diferentes não se misturam e reset zera a chave", async () => {
        const key = `teste:${orchestrator.uniqueIp()}`;
        await rateLimit.consume(key, { limit: 1, windowSeconds: 60 });
        await expect(rateLimit.consume(`${key}:outra`, { limit: 1, windowSeconds: 60 })).resolves.toBeDefined();

        await rateLimit.reset(key);
        await expect(rateLimit.consume(key, { limit: 1, windowSeconds: 60 })).resolves.toBeDefined();
    });

    test("tentativas simultâneas são contadas sem perder nenhuma", async () => {
        const key = `teste:${orchestrator.uniqueIp()}`;
        const results = await Promise.allSettled(Array.from({ length: 10 }, () => rateLimit.consume(key, { limit: 5, windowSeconds: 60 })));
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
        expect(results.filter((r) => r.status === "rejected")).toHaveLength(5);
    });
});
