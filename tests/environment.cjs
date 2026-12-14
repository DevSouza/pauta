// Ambiente de teste de um slot. Cada agente/terminal roda os testes num slot (TEST_SLOT=1, 2, ...) com recursos
// próprios, para várias suítes rodarem ao mesmo tempo sem uma apagar o banco da outra:
//   - porta do next dev: 3100 + N
//   - banco: pauta_test_N (criado por scripts/test.mjs se não existir)
//   - pasta de build do Next: .next-test-N
//   - serviço de push fake (testes de notificação push): porta 3200 + N
//
// Usado por scripts/test.mjs (que sobe o next dev do slot) e por jest.config.js (processo do Jest).

const BASE_PORT = 3100;
const PUSH_BASE_PORT = 3200;

function getSlot(value = process.env.TEST_SLOT || "1") {
    const slot = Number.parseInt(value, 10);
    if (!Number.isInteger(slot) || slot < 1 || slot > 50) {
        throw new Error(`TEST_SLOT inválido: "${value}". Use um número de 1 a 50.`);
    }
    return slot;
}

function withDatabase(connectionString, databaseName) {
    const url = new URL(connectionString);
    url.pathname = `/${databaseName}`;
    return url.toString();
}

function getTestEnvironment(slotValue) {
    const slot = getSlot(slotValue);
    const baseDatabaseUrl = process.env.DATABASE_URL;
    if (!baseDatabaseUrl) throw new Error("DATABASE_URL não definida (carregue o .env.development antes).");

    const databaseName = `pauta_test_${slot}`;
    const port = BASE_PORT + slot;
    const testDatabaseUrl = withDatabase(baseDatabaseUrl, databaseName);

    return {
        TEST_SLOT: String(slot),
        TEST_PORT: String(port),
        TEST_BASE_URL: `http://localhost:${port}`,
        TEST_DATABASE_NAME: databaseName,
        DATABASE_URL: testDatabaseUrl,
        DIRECT_URL: testDatabaseUrl,
        NEXT_DIST_DIR: `.next-test-${slot}`,
        // Links dos e-mails apontam para o servidor do slot.
        APP_URL: `http://localhost:${port}`,
        MAILPIT_URL: process.env.MAILPIT_URL || "http://localhost:8026",
        // Serviço de push fake do Jest (tests/pushServer.js): o servidor do slot aceita mandar push para cá.
        PUSH_TEST_ORIGIN: `http://127.0.0.1:${PUSH_BASE_PORT + slot}`,
    };
}

module.exports = { getSlot, getTestEnvironment, withDatabase };
