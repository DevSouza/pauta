import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authorization, { ROLES } from "models/authorization.js";
import user from "models/user.js";

// Membros de um grupo: listar, alterar papel, remover e sair.
//
// - Só Administradores alteram papéis e removem membros (grupo não arquivado).
// - Qualquer membro pode sair, inclusive de grupo arquivado.
// - O último Administrador ativo não pode sair, ser removido nem rebaixado.
// - Quem sai, é removido ou é rebaixado para Leitor deixa de estar atribuído às discussões daquele grupo.

function memberNotFound() {
    return new NotFoundError({
        message: "Membro não encontrado neste grupo.",
        action: "Atualize a lista de membros e tente novamente.",
    });
}

function lastAdminError(action) {
    return new ValidationError({
        message: `O grupo precisa de pelo menos um Administrador. Você não pode ${action} o último.`,
        action: "Promova outro membro a Administrador antes.",
    });
}

// Membros ativos (conta ativa e participação não encerrada), Administradores primeiro.
async function list(currentUserId, groupId) {
    await authorization.requireGroupAccess(currentUserId, groupId, { allowArchived: true });

    const result = await database.query({
        text: `
            SELECT m.role, m.joined_at, u.id, u.username, u.name, u.deleted_at, u.anonymized_at
            FROM memberships m
            JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1 AND m.left_at IS NULL AND m.suspended_at IS NULL
            ORDER BY
                CASE m.role WHEN 'admin' THEN 0 WHEN 'writer' THEN 1 WHEN 'commenter' THEN 2 ELSE 3 END,
                lower(u.name), lower(u.username);
        `,
        values: [groupId],
    });

    return result.rows.map((row) => ({
        user: user.toPublicJSON(row),
        role: row.role,
        joined_at: row.joined_at,
    }));
}

// Trava o grupo (FOR UPDATE) e devolve a participação ativa do alvo. Serializa as operações sobre membros de um
// mesmo grupo, para duas requisições ao mesmo tempo não removerem os dois últimos Administradores.
async function lockTarget(client, groupId, targetUserId) {
    await client.query({ text: "SELECT id FROM groups WHERE id = $1 FOR UPDATE;", values: [groupId] });

    const result = await client.query({
        text: `
            SELECT role FROM memberships
            WHERE group_id = $1 AND user_id = $2 AND left_at IS NULL AND suspended_at IS NULL;
        `,
        values: [groupId, targetUserId],
    });
    if (result.rowCount === 0) throw memberNotFound();
    return result.rows[0];
}

async function countActiveAdmins(client, groupId) {
    const result = await client.query({
        text: `
            SELECT count(*)::int AS count FROM memberships
            WHERE group_id = $1 AND role = 'admin' AND left_at IS NULL AND suspended_at IS NULL;
        `,
        values: [groupId],
    });
    return result.rows[0].count;
}

// Tira as atribuições do usuário nas discussões do grupo (quando ele sai, é removido ou vira Leitor).
async function clearAssignments(client, groupId, userId) {
    await client.query({
        text: "DELETE FROM post_assignees pa USING posts p WHERE pa.post_id = p.id AND p.group_id = $1 AND pa.user_id = $2;",
        values: [groupId, userId],
    });
    // O aviso de atribuição ainda não lido perde o sentido.
    await client.query({
        text: `
            DELETE FROM notifications n USING posts p
            WHERE n.post_id = p.id AND p.group_id = $1 AND n.user_id = $2 AND n.type = 'assigned' AND n.read_at IS NULL;
        `,
        values: [groupId, userId],
    });
}

async function changeRole(currentUserId, groupId, targetUserId, newRole) {
    await authorization.requireGroupAccess(currentUserId, groupId, { minRole: ROLES.ADMIN });
    if (!isUuid(targetUserId)) throw memberNotFound();
    if (!authorization.isValidRole(newRole)) {
        throw new ValidationError({
            message: "Papel inválido.",
            action: "Escolha entre Leitor, Comentarista, Escritor e Administrador.",
        });
    }

    await database.transaction(async (client) => {
        const target = await lockTarget(client, groupId, targetUserId);
        if (target.role === newRole) return;

        if (target.role === ROLES.ADMIN && newRole !== ROLES.ADMIN && (await countActiveAdmins(client, groupId)) <= 1) {
            throw lastAdminError("rebaixar");
        }

        await client.query({
            text: "UPDATE memberships SET role = $3, updated_at = now() WHERE group_id = $1 AND user_id = $2;",
            values: [groupId, targetUserId, newRole],
        });

        if (newRole === ROLES.READER) await clearAssignments(client, groupId, targetUserId);
    });

    return findActive(groupId, targetUserId);
}

// Remove um membro (Administrador) ou sai do grupo (o próprio usuário). Devolve `{ left: true }`.
async function remove(currentUserId, groupId, targetUserId) {
    const leaving = currentUserId === targetUserId;

    if (leaving) {
        // Sair não altera o conteúdo: vale também em grupo arquivado.
        await authorization.requireGroupAccess(currentUserId, groupId, { allowArchived: true });
    } else {
        await authorization.requireGroupAccess(currentUserId, groupId, { minRole: ROLES.ADMIN });
        if (!isUuid(targetUserId)) throw memberNotFound();
    }

    await database.transaction(async (client) => {
        const target = await lockTarget(client, groupId, targetUserId);

        if (target.role === ROLES.ADMIN && (await countActiveAdmins(client, groupId)) <= 1) {
            throw lastAdminError(leaving ? "sair sendo" : "remover");
        }

        await client.query({
            text: "UPDATE memberships SET left_at = now(), updated_at = now() WHERE group_id = $1 AND user_id = $2;",
            values: [groupId, targetUserId],
        });
        await clearAssignments(client, groupId, targetUserId);
    });

    return { group_id: groupId, user_id: targetUserId, left: true };
}

async function findActive(groupId, userId) {
    const result = await database.query({
        text: `
            SELECT m.role, m.joined_at, u.id, u.username, u.name, u.deleted_at, u.anonymized_at
            FROM memberships m JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1 AND m.user_id = $2 AND m.left_at IS NULL AND m.suspended_at IS NULL;
        `,
        values: [groupId, userId],
    });
    if (result.rowCount === 0) throw memberNotFound();
    const row = result.rows[0];
    return { user: user.toPublicJSON(row), role: row.role, joined_at: row.joined_at };
}

const membership = {
    list,
    changeRole,
    remove,
};

export default membership;
