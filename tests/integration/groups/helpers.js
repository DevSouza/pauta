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
            INSERT INTO posts (group_id, number, author_id, title, status, closed_at, closed_by)
            SELECT $1, next.last_discussion_number, $2, $3, $4::varchar,
                   CASE WHEN $4::varchar = 'closed' THEN now() ELSE NULL END,
                   CASE WHEN $4::varchar = 'closed' THEN $2::uuid ELSE NULL END
            FROM next
            RETURNING *;
        `,
        values: [groupId, authorId, title, status],
    });
    const discussion = result.rows[0];
    if (assigneeId) {
        await database.query({
            text: "INSERT INTO post_assignees (post_id, user_id, assigned_by) VALUES ($1, $2, $3);",
            values: [discussion.id, assigneeId, authorId],
        });
    }
    return discussion;
}

export async function getDiscussion(id) {
    const result = await database.query({ text: "SELECT * FROM posts WHERE id = $1 AND parent_id IS NULL;", values: [id] });
    return result.rows[0];
}

// Ids das pessoas atribuídas a uma discussão (tabela post_assignees).
export async function getAssigneeIds(discussionId) {
    const result = await database.query({
        text: "SELECT user_id FROM post_assignees WHERE post_id = $1 ORDER BY created_at;",
        values: [discussionId],
    });
    return result.rows.map((row) => row.user_id);
}

export async function getMembership(groupId, userId) {
    const result = await database.query({
        text: "SELECT * FROM memberships WHERE group_id = $1 AND user_id = $2;",
        values: [groupId, userId],
    });
    return result.rows[0];
}

// Espera um e-mail **novo** para `to` (que não existia no `cursor` de orchestrator.mailCursor) e devolve
// `{ message, link, token }` do link /convites/<token>.
export async function waitForInvitationEmail(to, cursor) {
    const message = await orchestrator.getLastEmail(to, { after: cursor });
    const link = orchestrator.extractLink(message.text, "/convites/");
    return { message, link, token: orchestrator.extractTokenFromLink(link) };
}

// Convida pela API e devolve o token do link enviado por e-mail.
export async function inviteAndGetToken({ groupId, cookie, email, role = "writer" }) {
    const to = email.toLowerCase();
    const cursor = await orchestrator.mailCursor(to);
    const response = await call("POST", `/api/v1/groups/${groupId}/invitations`, { cookie, body: { email, role } });
    if (response.status !== 201 && response.status !== 200) {
        throw new Error(`Convite falhou: ${response.status} ${JSON.stringify(response.body)}`);
    }
    const { message, link, token } = await waitForInvitationEmail(to, cursor);
    return { token, invitation: response.body, message, link };
}
