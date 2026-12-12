import { runner } from "node-pg-migrate";
import { resolve } from "node:path";
import database from "infra/database.js";

// Roda as migrations de infra/migrations pelo código (mesmo padrão do clone-tabnews). Usado pelo endpoint
// /api/v1/migrations em desenvolvimento e teste. Em produção as migrations rodam pela linha de comando no deploy
// (`npm run migrations:deploy`), nunca por uma requisição HTTP.

const defaultMigrationOptions = {
    dryRun: true,
    dir: resolve("infra", "migrations"),
    direction: "up",
    log: () => {},
    migrationsTable: "pgmigrations",
};

async function withMigrationClient(callback) {
    let dbClient;

    try {
        dbClient = await database.getNewClient({
            connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL,
        });
        return await callback(dbClient);
    } finally {
        await dbClient?.end();
    }
}

async function listPendingMigrations() {
    return withMigrationClient((dbClient) => runner({ ...defaultMigrationOptions, dbClient }));
}

async function runPendingMigrations() {
    return withMigrationClient((dbClient) => runner({ ...defaultMigrationOptions, dryRun: false, dbClient }));
}

const migrator = {
    listPendingMigrations,
    runPendingMigrations,
};

export default migrator;
