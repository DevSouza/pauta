import database from "infra/database.js";
import { ROLES } from "models/authorization.js";
import orchestrator from "tests/orchestrator.js";

// Helpers dos testes de discussões e comentários.

// Chamada à API do slot. Devolve { status, body } (body = JSON ou null).
export async function call(path, { method = "GET", cookie, body } = {}) {
    const response = await fetch(`${orchestrator.BASE_URL}${path}`, {
        method,
        headers: {
            ...(cookie ? { cookie } : {}),
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
}

// Grupo com um membro de cada papel e alguém de fora. Cada pessoa vem com `cookie`.
export async function createScenario() {
    const admin = await orchestrator.createAuthenticatedUser({ name: "Ana Admin" });
    const group = await orchestrator.createGroup({ ownerId: admin.user.id, name: "Financeiro" });

    const writer = await orchestrator.createAuthenticatedUser({ name: "Bruno Escritor" });
    const otherWriter = await orchestrator.createAuthenticatedUser({ name: "Bia Escritora" });
    const commenter = await orchestrator.createAuthenticatedUser({ name: "Carla Comentarista" });
    const otherCommenter = await orchestrator.createAuthenticatedUser({ name: "Caio Comentarista" });
    const reader = await orchestrator.createAuthenticatedUser({ name: "Rui Leitor" });
    const outsider = await orchestrator.createAuthenticatedUser({ name: "Olga de Fora" });

    await orchestrator.addMember(group.id, writer.user.id, ROLES.WRITER);
    await orchestrator.addMember(group.id, otherWriter.user.id, ROLES.WRITER);
    await orchestrator.addMember(group.id, commenter.user.id, ROLES.COMMENTER);
    await orchestrator.addMember(group.id, otherCommenter.user.id, ROLES.COMMENTER);
    await orchestrator.addMember(group.id, reader.user.id, ROLES.READER);

    return { group, admin, writer, otherWriter, commenter, otherCommenter, reader, outsider };
}

export async function createDiscussion(groupId, cookie, overrides = {}) {
    const { status, body } = await call(`/api/v1/groups/${groupId}/discussions`, {
        method: "POST",
        cookie,
        body: { title: "Fluxo de aprovação de reembolsos", content_md: "## Contexto\nPedidos chegam pelo chat.", ...overrides },
    });
    if (status !== 201) throw new Error(`Falha ao criar discussão: ${status} ${JSON.stringify(body)}`);
    return body;
}

export async function createComment(discussionId, cookie, content = "Concordo com a proposta.") {
    const { status, body } = await call(`/api/v1/discussions/${discussionId}/comments`, {
        method: "POST",
        cookie,
        body: { content_md: content },
    });
    if (status !== 201) throw new Error(`Falha ao comentar: ${status} ${JSON.stringify(body)}`);
    return body;
}

export async function archiveGroup(groupId, userId) {
    await database.query({
        text: "UPDATE groups SET archived_at = now(), archived_by = $2 WHERE id = $1;",
        values: [groupId, userId],
    });
}

export async function trashGroup(groupId, userId) {
    await database.query({
        text: "UPDATE groups SET deleted_at = now(), deleted_by = $2 WHERE id = $1;",
        values: [groupId, userId],
    });
}

export async function setDiscussionStatus(discussionId, cookie, status) {
    return call(`/api/v1/discussions/${discussionId}/status`, { method: "PATCH", cookie, body: { status } });
}

export async function setAssignees(discussionId, cookie, assigneeIds) {
    return call(`/api/v1/discussions/${discussionId}/assignees`, { method: "PUT", cookie, body: { assignee_ids: assigneeIds } });
}

export async function prepareDatabase() {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
}
