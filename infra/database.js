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
    let client;
    try {
        client = await getNewClient();
    } catch (error) {
        throw new ServiceError({ message: "Erro na conexão com o banco.", cause: error });
    }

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

// Erros do Postgres chegam embrulhados em ServiceError (por query()) ou crus (dentro de transaction()). Estas
// funções olham o código original nos dois casos.
// 23505 = unique_violation. Use para transformar e-mail/username duplicado (corrida entre requisições) em
// ValidationError, opcionalmente filtrando pelo nome do índice/constraint.
function isUniqueViolation(error, constraint) {
    const pgError = error?.code ? error : error?.cause;
    if (pgError?.code !== "23505") return false;
    return constraint ? pgError.constraint === constraint : true;
}

const database = {
    query,
    getNewClient,
    transaction,
    isUniqueViolation,
};

export default database;
