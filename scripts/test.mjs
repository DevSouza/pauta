// Roda a suíte de testes num slot isolado (TEST_SLOT, padrão 1):
//   1. sobe a infra Docker (Postgres + Mailpit) e espera ficar saudável;
//   2. cria o banco pauta_test_N se não existir;
//   3. sobe um `next dev` só deste slot (porta 3100+N, distDir .next-test-N), com o banco do slot;
//   4. roda o Jest (argumentos extras são repassados: `npm test -- tests/integration/account`);
//   5. derruba o next dev e sai com o código do Jest.
//
// Uso:  npm test            (slot 1)
//       TEST_SLOT=3 npm test
//       npm run test:watch
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import dotenv from "dotenv";
import pg from "pg";

const require = createRequire(import.meta.url);
const { getTestEnvironment, withDatabase } = require("../tests/environment.cjs");

dotenv.config({ path: ".env.development", quiet: true });
const baseDatabaseUrl = process.env.DATABASE_URL;
const testEnv = getTestEnvironment();
const env = { ...process.env, ...testEnv };

const jestArgs = process.argv.slice(2);
const isWindows = process.platform === "win32";

function log(message) {
    console.log(`\x1b[36m[test slot ${testEnv.TEST_SLOT}]\x1b[0m ${message}`);
}

function startServices() {
    log("Subindo Postgres e Mailpit...");
    const result = spawnSync("docker", ["compose", "-f", "infra/docker-compose.development.yml", "up", "-d", "--wait"], {
        stdio: "inherit",
    });
    if (result.status !== 0) {
        throw new Error("Não foi possível subir a infra Docker. O Docker está aberto?");
    }
}

async function ensureDatabase() {
    // Conecta no banco de desenvolvimento só para criar o do slot.
    const client = new pg.Client({ connectionString: withDatabase(baseDatabaseUrl, "pauta") });
    await client.connect();
    try {
        const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1;", [testEnv.TEST_DATABASE_NAME]);
        if (exists.rowCount === 0) {
            log(`Criando o banco ${testEnv.TEST_DATABASE_NAME}...`);
            await client.query(`CREATE DATABASE "${testEnv.TEST_DATABASE_NAME}";`);
        }
    } finally {
        await client.end();
    }
}

function startNextDev() {
    // Log no próprio projeto (pasta ignorada), não no diretório temporário do sistema.
    mkdirSync(".test-logs", { recursive: true });
    const logPath = join(".test-logs", `next-dev-slot-${testEnv.TEST_SLOT}.log`);
    const logStream = createWriteStream(logPath);
    const nextBin = require.resolve("next/dist/bin/next");

    log(`Subindo next dev em ${testEnv.TEST_BASE_URL} (log: ${logPath})`);
    const child = spawn(process.execPath, [nextBin, "dev", "-p", testEnv.TEST_PORT], {
        env,
        stdio: ["ignore", "pipe", "pipe"],
        detached: !isWindows,
    });
    child.stdout.pipe(logStream);
    child.stderr.pipe(logStream);
    return { child, logPath };
}

function killTree(child) {
    if (!child || child.exitCode !== null) return;
    try {
        if (isWindows) {
            spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        } else {
            process.kill(-child.pid, "SIGTERM");
        }
    } catch {
        // Já encerrado.
    }
}

function runJest() {
    const jestBin = require.resolve("jest/bin/jest");
    return new Promise((resolve) => {
        const child = spawn(process.execPath, [jestBin, "--runInBand", ...jestArgs], { env, stdio: "inherit" });
        child.on("exit", (code) => resolve(code ?? 1));
    });
}

let server;

async function main() {
    startServices();
    await ensureDatabase();
    server = startNextDev();

    const exitCode = await runJest();
    if (exitCode !== 0) log(`Falhou. Log do next dev deste slot: ${server.logPath}`);
    return exitCode;
}

for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        killTree(server?.child);
        process.exit(130);
    });
}

main()
    .then((code) => {
        killTree(server?.child);
        process.exit(code);
    })
    .catch((error) => {
        console.error(error);
        killTree(server?.child);
        process.exit(1);
    });
