import { Client } from "pg";
import { ServiceError } from "infra/errors.js";

// Acesso ao Postgres com o driver `pg` direto e SQL escrito à mão (mesmo padrão do clone-tabnews).
//
// Um client novo por operação, fechado no fim: na Vercel cada função é efêmera e um pool em memória vazaria
// conexões entre execuções congeladas. Quem segura o número de conexões é o pooler do Neon (DATABASE_URL com
// "-pooler" no host). Localmente, o Postgres do Docker (infra/docker-compose.development.yml).
//
// SSL vem da própria URL (`?sslmode=require` no Neon); a URL local não tem, então a conexão local é sem SSL.

async function query(queryObject) {
    let client;

    try {
        client = await getNewClient();
        return await client.query(queryObject);
    } catch (error) {
        throw new ServiceError({
            message: "Erro na conexão com o banco ou na query.",
            cause: error,
        });
    } finally {
        await client?.end();
    }
}

// `connectionString` é opcional: as migrations usam a DIRECT_URL (sem pooler), porque o node-pg-migrate segura um
// advisory lock durante a execução e isso não funciona através do PgBouncer em modo transação.
async function getNewClient({ connectionString = process.env.DATABASE_URL } = {}) {
    const client = new Client({ connectionString });
    await client.connect();
    return client;
}

// Executa `callback(client)` dentro de BEGIN/COMMIT, com ROLLBACK se algo falhar. Use quando várias escritas precisam
// acontecer juntas (ex.: exclusão definitiva de um grupo da lixeira, reativação de conta).
async function transaction(callback) {
    const client = await getNewClient();

    try {
        await client.query("BEGIN");
        const result = await callback(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        await client.end();
    }
}

const database = {
    query,
    getNewClient,
    transaction,
};

export default database;
