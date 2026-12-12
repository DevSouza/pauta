import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

const CRON_URL = () => `${orchestrator.BASE_URL}/api/v1/cron/daily`;

function runCron(authorization = `Bearer ${process.env.CRON_SECRET}`) {
    return fetch(CRON_URL(), { headers: authorization ? { authorization } : {} });
}

async function ageUser(userId, days) {
    await database.query({ text: "UPDATE users SET deleted_at = now() - make_interval(days => $2) WHERE id = $1;", values: [userId, days] });
}

async function row(table, id) {
    return (await database.query({ text: `SELECT * FROM ${table} WHERE id = $1;`, values: [id] })).rows[0];
}

describe("GET /api/v1/cron/daily — autorização", () => {
    test("sem Authorization responde 401", async () => {
        expect((await runCron(null)).status).toBe(401);
    });

    test("com segredo errado responde 401", async () => {
        expect((await runCron("Bearer segredo-errado")).status).toBe(401);
        expect((await runCron(process.env.CRON_SECRET)).status).toBe(401);
    });

    test("só GET: POST responde 405", async () => {
        const response = await fetch(CRON_URL(), { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
        expect(response.status).toBe(405);
    });
});

describe("GET /api/v1/cron/daily — rotinas", () => {
    test("anonimiza contas desativadas há 30+ dias, encerra participações e libera e-mail/username", async () => {
        const admin = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: admin.id });

        const old = await orchestrator.createUser({ deleted: true });
        await ageUser(old.id, 31);
        await orchestrator.addMember(group.id, old.id, "writer", { suspended: true });
        await orchestrator.createSession(old.id);

        const recent = await orchestrator.createUser({ deleted: true });
        await ageUser(recent.id, 29);

        const response = await runCron();
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.results.anonymized_accounts).toBeGreaterThanOrEqual(1);
        expect(body.errors).toEqual({});

        const anonymized = await row("users", old.id);
        expect(anonymized.anonymized_at).not.toBeNull();
        expect(anonymized.email).toBeNull();
        expect(anonymized.username).toBeNull();
        expect(anonymized.password_hash).toBeNull();
        expect(anonymized.name).toBe("Usuário removido");

        const membership = (
            await database.query({ text: "SELECT * FROM memberships WHERE group_id = $1 AND user_id = $2;", values: [group.id, old.id] })
        ).rows[0];
        expect(membership.left_at).not.toBeNull();
        expect(membership.suspended_at).toBeNull();

        const sessions = await database.query({ text: "SELECT count(*)::int AS n FROM sessions WHERE user_id = $1;", values: [old.id] });
        expect(sessions.rows[0].n).toBe(0);

        // Ainda dentro dos 30 dias: continua reativável.
        const stillDeactivated = await row("users", recent.id);
        expect(stillDeactivated.anonymized_at).toBeNull();
        expect(stillDeactivated.email).toBe(recent.email);

        // E-mail e username liberados para um cadastro novo.
        const reused = await orchestrator.createUser({ email: old.email, username: old.username });
        expect(reused.email).toBe(old.email);
    });

    test("apaga de vez grupos na lixeira há 30+ dias, com tudo dentro; os recentes ficam", async () => {
        const admin = await orchestrator.createUser();
        const oldGroup = await orchestrator.createGroup({ ownerId: admin.id, deleted: true });
        const recentGroup = await orchestrator.createGroup({ ownerId: admin.id, deleted: true });
        await database.query({ text: "UPDATE groups SET deleted_at = now() - interval '31 days' WHERE id = $1;", values: [oldGroup.id] });
        await database.query({ text: "UPDATE groups SET deleted_at = now() - interval '29 days' WHERE id = $1;", values: [recentGroup.id] });
        await database.query({
            text: "INSERT INTO posts (group_id, number, author_id, title, status) VALUES ($1, 1, $2, 'Velha', 'open');",
            values: [oldGroup.id, admin.id],
        });

        const response = await runCron();
        expect(response.status).toBe(200);

        expect(await row("groups", oldGroup.id)).toBeUndefined();
        expect(await row("groups", recentGroup.id)).toBeDefined();
        const leftovers = await database.query({
            text: "SELECT (SELECT count(*) FROM memberships WHERE group_id = $1) + (SELECT count(*) FROM posts WHERE group_id = $1) AS n;",
            values: [oldGroup.id],
        });
        expect(Number(leftovers.rows[0].n)).toBe(0);
    });

    test("marca convites vencidos como expired e apaga sessões, links e janelas de rate limit vencidos", async () => {
        const admin = await orchestrator.createUser();
        const group = await orchestrator.createGroup({ ownerId: admin.id });
        const invitation = (
            await database.query({
                text: `INSERT INTO invitations (group_id, invited_by, email, role, token_hash, expires_at)
                       VALUES ($1, $2, $3, 'reader', $4, now() - interval '1 minute') RETURNING id;`,
                values: [group.id, admin.id, orchestrator.uniqueEmail(), "a".repeat(64)],
            })
        ).rows[0];

        await database.query({
            text: "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() - interval '1 minute');",
            values: [admin.id, "b".repeat(64)],
        });
        await database.query({
            text: "INSERT INTO auth_tokens (user_id, type, token_hash, expires_at) VALUES ($1, 'reset_password', $2, now() - interval '2 days');",
            values: [admin.id, "c".repeat(64)],
        });
        await database.query({
            text: "INSERT INTO rate_limits (key, window_start, count) VALUES ('teste:cron', now() - interval '2 days', 3);",
        });

        const response = await runCron();
        expect(response.status).toBe(200);
        const { results } = await response.json();
        expect(results.expired_invitations).toBeGreaterThanOrEqual(1);

        expect((await row("invitations", invitation.id)).status).toBe("expired");
        const counts = await database.query({
            text: `SELECT
                     (SELECT count(*) FROM sessions WHERE token_hash = $1)::int AS sessions,
                     (SELECT count(*) FROM auth_tokens WHERE token_hash = $2)::int AS tokens,
                     (SELECT count(*) FROM rate_limits WHERE key = 'teste:cron')::int AS windows;`,
            values: ["b".repeat(64), "c".repeat(64)],
        });
        expect(counts.rows[0]).toEqual({ sessions: 0, tokens: 0, windows: 0 });
    });

    test("é idempotente: a segunda execução seguida não encontra nada a fazer", async () => {
        await runCron();
        const second = await runCron();
        expect(second.status).toBe(200);
        const { results } = await second.json();
        expect(results.anonymized_accounts).toBe(0);
        expect(results.purged_groups).toBe(0);
        expect(results.expired_invitations).toBe(0);
    });
});
