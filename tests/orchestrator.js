import retry from "async-retry";
import { randomUUID } from "node:crypto";
import database from "infra/database.js";
import authorization from "models/authorization.js";
import password from "models/password.js";
import session from "models/session.js";

// Helpers dos testes de integração (mesmo papel do orchestrator do clone-tabnews).
// Tudo aponta para o slot atual (TEST_SLOT): servidor em TEST_BASE_URL e banco pauta_test_N.
//
//   beforeAll(async () => {
//       await orchestrator.waitForAllServices();
//       await orchestrator.clearDatabase();
//       await orchestrator.runPendingMigrations();
//   });

export const BASE_URL = process.env.TEST_BASE_URL;
const MAILPIT_URL = process.env.MAILPIT_URL || "http://localhost:8026";

// Senha de todos os usuários criados por createUser (a não ser que outra seja passada).
export const DEFAULT_PASSWORD = "senha-de-teste-123";

async function waitForAllServices() {
    await waitForWebServer();
    await waitForMailServer();

    async function waitForWebServer() {
        // A primeira compilação do next dev pode levar alguns segundos.
        return retry(
            async () => {
                const response = await fetch(`${BASE_URL}/api/v1/status`);
                if (response.status !== 200) throw new Error(`status ${response.status}`);
            },
            { retries: 120, minTimeout: 500, maxTimeout: 1000 },
        );
    }

    async function waitForMailServer() {
        return retry(
            async () => {
                const response = await fetch(`${MAILPIT_URL}/api/v1/info`);
                if (response.status !== 200) throw new Error(`status ${response.status}`);
            },
            { retries: 60, minTimeout: 250, maxTimeout: 500 },
        );
    }
}

// Apaga tudo do banco do slot (inclusive o histórico de migrations).
async function clearDatabase() {
    await database.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
}

// Pelo endpoint HTTP, como no clone-tabnews (o node-pg-migrate 9 é ESM-only e não roda dentro do Jest).
async function runPendingMigrations() {
    const response = await fetch(`${BASE_URL}/api/v1/migrations`, { method: "POST" });
    if (response.status !== 200 && response.status !== 201) {
        throw new Error(`Falha ao rodar migrations: ${response.status} ${await response.text()}`);
    }
}

// ---------- Dados únicos (as suítes não dependem de ordem nem de banco vazio) ----------

function uniqueSuffix() {
    return randomUUID().replaceAll("-", "").slice(0, 12);
}

function uniqueEmail(prefix = "pessoa") {
    return `${prefix}.${uniqueSuffix()}@exemplo.test`;
}

function uniqueUsername(prefix = "u") {
    return `${prefix}_${uniqueSuffix()}`.slice(0, 30);
}

// IP fictício único, para endpoints com rate limit: mande como header `x-real-ip`.
function uniqueIp() {
    const bytes = randomUUID().replaceAll("-", "");
    return `10.${parseInt(bytes.slice(0, 2), 16)}.${parseInt(bytes.slice(2, 4), 16)}.${parseInt(bytes.slice(4, 6), 16)}`;
}

// ---------- Usuários e sessões ----------

// Cria um usuário direto no banco. Por padrão: e-mail confirmado, conta ativa, senha DEFAULT_PASSWORD.
// Opções: { username, email, name, password, emailVerified: false, deleted: true, anonymized: true }.
// Devolve a linha do banco + `password` (texto puro).
async function createUser(overrides = {}) {
    const plainPassword = overrides.password ?? DEFAULT_PASSWORD;
    const values = {
        username: overrides.username ?? uniqueUsername(),
        email: (overrides.email ?? uniqueEmail()).toLowerCase(),
        name: overrides.name ?? "Pessoa de Teste",
        passwordHash: await password.hash(plainPassword),
        emailVerified: overrides.emailVerified ?? true,
        deleted: overrides.deleted ?? Boolean(overrides.anonymized),
        anonymized: overrides.anonymized ?? false,
    };

    const result = await database.query({
        text: `
            INSERT INTO users (username, email, name, password_hash, email_verified_at, deleted_at, anonymized_at)
            VALUES (
                CASE WHEN $7 THEN NULL ELSE $1 END,
                CASE WHEN $7 THEN NULL ELSE $2 END,
                $3,
                CASE WHEN $7 THEN NULL ELSE $4 END,
                CASE WHEN $5 THEN now() ELSE NULL END,
                CASE WHEN $6 THEN now() ELSE NULL END,
                CASE WHEN $7 THEN now() ELSE NULL END
            )
            RETURNING *;
        `,
        values: [values.username, values.email, values.name, values.passwordHash, values.emailVerified, values.deleted, values.anonymized],
    });

    return { ...result.rows[0], password: plainPassword };
}

// Cria uma sessão e devolve o token (valor do cookie `pauta_session`).
async function createSession(userId) {
    const created = await session.create(userId, { ip: "127.0.0.1", userAgent: "jest" });
    return created.token;
}

// Header Cookie pronto para fetch: `fetch(url, { headers: { cookie: orchestrator.sessionCookie(token) } })`.
function sessionCookie(sessionToken) {
    return `pauta_session=${sessionToken}`;
}

// Atalho: usuário + sessão. Devolve `{ user, sessionToken, cookie }`.
async function createAuthenticatedUser(overrides = {}) {
    const user = await createUser(overrides);
    const sessionToken = await createSession(user.id);
    return { user, sessionToken, cookie: sessionCookie(sessionToken) };
}

// ---------- Grupos ----------

// Cria um grupo com `ownerId` como Administrador. Opções: { name, description, archived: true, deleted: true }.
async function createGroup({ ownerId, name, description = "", archived = false, deleted = false } = {}) {
    if (!ownerId) throw new Error("createGroup precisa de ownerId");

    const result = await database.query({
        text: `
            INSERT INTO groups (name, description, created_by, archived_at, archived_by, deleted_at, deleted_by)
            VALUES (
                $1, $2, $3,
                CASE WHEN $4 THEN now() ELSE NULL END, CASE WHEN $4 THEN $3::uuid ELSE NULL END,
                CASE WHEN $5 THEN now() ELSE NULL END, CASE WHEN $5 THEN $3::uuid ELSE NULL END
            )
            RETURNING *;
        `,
        values: [name ?? `Grupo ${uniqueSuffix()}`, description, ownerId, archived, deleted],
    });
    const group = result.rows[0];
    await addMember(group.id, ownerId, authorization.ROLES.ADMIN);
    return group;
}

// Adiciona (ou atualiza) a participação. Opções: { suspended: true, left: true }.
async function addMember(groupId, userId, role = authorization.ROLES.READER, { suspended = false, left = false } = {}) {
    const result = await database.query({
        text: `
            INSERT INTO memberships (group_id, user_id, role, suspended_at, left_at)
            VALUES ($1, $2, $3, CASE WHEN $4 THEN now() ELSE NULL END, CASE WHEN $5 THEN now() ELSE NULL END)
            ON CONFLICT (group_id, user_id) DO UPDATE
               SET role = EXCLUDED.role, suspended_at = EXCLUDED.suspended_at, left_at = EXCLUDED.left_at, updated_at = now()
            RETURNING *;
        `,
        values: [groupId, userId, role, suspended, left],
    });
    return result.rows[0];
}

// ---------- E-mail (Mailpit) ----------

// Mensagens do Mailpit para `to`, da mais nova para a mais antiga. Busca por destinatário: nunca apaga mensagens
// (o Mailpit é compartilhado entre os slots).
async function searchEmails(to, { limit = 50 } = {}) {
    const query = encodeURIComponent(`to:"${String(to).toLowerCase()}"`);
    const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}&limit=${limit}`);
    if (!response.ok) throw new Error(`Mailpit respondeu ${response.status}`);
    const { messages = [] } = await response.json();
    return messages;
}

// Marca "o que já existe" na caixa de um ou mais destinatários, ANTES da ação que envia o e-mail:
//
//   const cursor = await orchestrator.mailCursor(email);
//   await call("/api/v1/password-resets", { method: "POST", body: { email } });
//   const message = await orchestrator.getLastEmail(email, { after: cursor });
//
// O cursor é o conjunto de IDs das mensagens já existentes. Comparar IDs (e não datas) evita dois problemas reais:
// e-mails para o mesmo endereço no mesmo instante (empate na ordenação) e relógio do Docker defasado do host.
async function mailCursor(...addresses) {
    const ids = new Set();
    for (const address of addresses.flat()) {
        for (const message of await searchEmails(address)) ids.add(message.ID);
    }
    return { ids };
}

// Último e-mail para `to`, esperando ele chegar (até ~20 s, a suíte completa deixa o servidor lento).
// Com `{ after: cursor }`, só vale uma mensagem que não existia quando o cursor foi criado.
// Devolve `{ id, subject, text, html, to, createdAt }`.
async function getLastEmail(to, { after } = {}) {
    return retry(
        async () => {
            const messages = await searchEmails(to);
            const candidates = after ? messages.filter((message) => !after.ids.has(message.ID)) : messages;
            const latest = candidates[0];

            if (!latest) throw new Error(after ? `Nenhum e-mail novo para ${to}` : `Nenhum e-mail para ${to}`);

            const messageResponse = await fetch(`${MAILPIT_URL}/api/v1/message/${latest.ID}`);
            const message = await messageResponse.json();
            return {
                id: message.ID,
                subject: message.Subject,
                text: message.Text,
                html: message.HTML,
                to: message.To.map((recipient) => recipient.Address),
                createdAt: new Date(latest.Created),
            };
        },
        { retries: 80, minTimeout: 250, maxTimeout: 250 },
    );
}

// Primeiro link do texto do e-mail. Com `pathPrefix` ("/confirmar-email/"), só links com esse caminho.
function extractLink(text, pathPrefix = "") {
    const links = (text || "").match(/https?:\/\/[^\s<>"')\]]+/g) || [];
    const link = links.find((candidate) => new URL(candidate).pathname.startsWith(pathPrefix));
    if (!link) throw new Error(`Nenhum link${pathPrefix ? ` com ${pathPrefix}` : ""} no e-mail`);
    return link;
}

// Último segmento do caminho do link (o token em /confirmar-email/<token>).
function extractTokenFromLink(link) {
    return new URL(link).pathname.split("/").filter(Boolean).pop();
}

const orchestrator = {
    BASE_URL,
    DEFAULT_PASSWORD,
    waitForAllServices,
    clearDatabase,
    runPendingMigrations,
    uniqueEmail,
    uniqueUsername,
    uniqueIp,
    createUser,
    createSession,
    sessionCookie,
    createAuthenticatedUser,
    createGroup,
    addMember,
    mailCursor,
    getLastEmail,
    extractLink,
    extractTokenFromLink,
};

export default orchestrator;
