import retry from "async-retry";
import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";

// Helpers dos testes de grupos (2B). Não é um arquivo de teste (não termina em .test.js).

// Chamada à API do slot: `await call("POST", "/api/v1/groups", { cookie, body: { name } })`.
// Devolve `{ status, body }`.
export async function call(method, path, { cookie, body, headers } = {}) {
    const response = await fetch(`${orchestrator.BASE_URL}${path}`, {
        method,
        headers: {
            ...(cookie ? { cookie } : {}),
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            "x-real-ip": orchestrator.uniqueIp(),
            ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let parsed = null;
    try {
        parsed = text ? JSON.parse(text) : null;
    } catch {
        parsed = text;
    }
    return { status: response.status, body: parsed };
}

// Grupo com um Administrador logado: `{ admin, cookie, group }`.
export async function groupWithAdmin(groupOptions = {}) {
    const { user: admin, cookie } = await orchestrator.createAuthenticatedUser();
    const group = await orchestrator.createGroup({ ownerId: admin.id, ...groupOptions });
    return { admin, cookie, group };
}

// Membro logado com o papel dado: `{ user, cookie }`.
export async function memberWithRole(groupId, role, userOptions = {}) {
    const authenticated = await orchestrator.createAuthenticatedUser(userOptions);
    await orchestrator.addMember(groupId, authenticated.user.id, role);
    return authenticated;
}

// Discussão inserida direto no banco (a API de discussões é da frente 2C).
export async function insertDiscussion(groupId, authorId, { assigneeId = null, status = "open", title = "Discussão de teste" } = {}) {
    const result = await database.query({
        text: `
            WITH next AS (
                UPDATE groups SET last_discussion_number = last_discussion_number + 1 WHERE id = $1
                RETURNING last_discussion_number
            )
            INSERT INTO discussions (group_id, number, author_id, assignee_id, title, status, closed_at, closed_by)
            SELECT $1, next.last_discussion_number, $2, $3, $4, $5::varchar,
                   CASE WHEN $5::varchar = 'closed' THEN now() ELSE NULL END,
                   CASE WHEN $5::varchar = 'closed' THEN $2::uuid ELSE NULL END
            FROM next
            RETURNING *;
        `,
        values: [groupId, authorId, assigneeId, title, status],
    });
    return result.rows[0];
}

export async function getDiscussion(id) {
    const result = await database.query({ text: "SELECT * FROM discussions WHERE id = $1;", values: [id] });
    return result.rows[0];
}

export async function getMembership(groupId, userId) {
    const result = await database.query({
        text: "SELECT * FROM memberships WHERE group_id = $1 AND user_id = $2;",
        values: [groupId, userId],
    });
    return result.rows[0];
}

const MAILPIT_URL = process.env.MAILPIT_URL || "http://localhost:8026";

// Id do e-mail mais recente para `to` (ou null). Usado para esperar um e-mail **novo** comparando ids, e não datas:
// o relógio do container do Mailpit pode estar alguns segundos atrás do host (ex.: logo depois de reiniciar o WSL),
// e aí o filtro `since` do orchestrator.getLastEmail descartaria a mensagem nova.
export async function lastEmailId(to) {
    const query = encodeURIComponent(`to:"${to}"`);
    const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}&limit=1`);
    const { messages = [] } = await response.json();
    return messages[0]?.ID ?? null;
}

// Espera um e-mail para `to` diferente de `previousId` e devolve `{ message, token }` do link /convites/<token>.
export async function waitForInvitationEmail(to, previousId) {
    const message = await retry(
        async () => {
            const latest = await orchestrator.getLastEmail(to);
            if (latest.id === previousId) throw new Error(`Nenhum e-mail novo para ${to}`);
            return latest;
        },
        { retries: 40, minTimeout: 250, maxTimeout: 250 },
    );
    const link = orchestrator.extractLink(message.text, "/convites/");
    return { message, link, token: orchestrator.extractTokenFromLink(link) };
}

// Convida pela API e devolve o token do link enviado por e-mail.
export async function inviteAndGetToken({ groupId, cookie, email, role = "writer" }) {
    const to = email.toLowerCase();
    const previousId = await lastEmailId(to);
    const response = await call("POST", `/api/v1/groups/${groupId}/invitations`, { cookie, body: { email, role } });
    if (response.status !== 201 && response.status !== 200) {
        throw new Error(`Convite falhou: ${response.status} ${JSON.stringify(response.body)}`);
    }
    const { message, link, token } = await waitForInvitationEmail(to, previousId);
    return { token, invitation: response.body, message, link };
}
