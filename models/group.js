import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authorization, { ROLES } from "models/authorization.js";
import user from "models/user.js";

// Grupos (sempre privados): criar, listar, editar, arquivar, lixeira e restauração (proposta.md, seção 3.3).
// O acesso a um grupo ativo passa por authorization.requireGroupAccess; a lixeira consulta direto (o grupo está com
// deleted_at e não passa por aquela função).

export const NAME_MAX_LENGTH = 80;
export const DESCRIPTION_MAX_LENGTH = 500;
export const TRASH_RETENTION_DAYS = 30;

// ---------- Validação ----------

function normalizeName(name) {
    if (typeof name !== "string" || !name.trim()) {
        throw new ValidationError({ message: "Informe o nome do grupo.", action: "Dê um nome para o grupo." });
    }
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (trimmed.length > NAME_MAX_LENGTH) {
        throw new ValidationError({
            message: `O nome do grupo pode ter no máximo ${NAME_MAX_LENGTH} caracteres.`,
            action: "Use um nome mais curto.",
        });
    }
    return trimmed;
}

function normalizeDescription(description) {
    if (description === undefined || description === null) return "";
    if (typeof description !== "string") {
        throw new ValidationError({ message: "A descrição precisa ser um texto.", action: "Ajuste a descrição do grupo." });
    }
    const trimmed = description.trim();
    if (trimmed.length > DESCRIPTION_MAX_LENGTH) {
        throw new ValidationError({
            message: `A descrição pode ter no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`,
            action: "Encurte a descrição.",
        });
    }
    return trimmed;
}

// ---------- Leitura ----------

// Contagens exibidas na lista e no cabeçalho do grupo.
const COUNTS_SQL = `
    (SELECT count(*)::int FROM memberships mc
      WHERE mc.group_id = g.id AND mc.left_at IS NULL AND mc.suspended_at IS NULL) AS members_count,
    (SELECT count(*)::int FROM posts d
      WHERE d.group_id = g.id AND d.parent_id IS NULL AND d.deleted_at IS NULL AND d.status = 'open') AS open_discussions_count
`;

// Grupos (não excluídos) em que o usuário é membro ativo, com o papel dele.
async function listForUser(userId) {
    const result = await database.query({
        text: `
            SELECT g.*, m.role, m.joined_at, ${COUNTS_SQL}
            FROM groups g
            JOIN memberships m ON m.group_id = g.id AND m.user_id = $1 AND m.left_at IS NULL AND m.suspended_at IS NULL
            WHERE g.deleted_at IS NULL
            ORDER BY (g.archived_at IS NOT NULL), lower(g.name), g.created_at;
        `,
        values: [userId],
    });
    return result.rows.map(toJSON);
}

// Grupo com o papel do usuário e as contagens. 404 para quem não é membro ativo.
async function findForUser(userId, groupId) {
    await authorization.requireGroupAccess(userId, groupId, { allowArchived: true });

    const result = await database.query({
        text: `
            SELECT g.*, m.role, m.joined_at, ${COUNTS_SQL}
            FROM groups g
            JOIN memberships m ON m.group_id = g.id AND m.user_id = $2
            WHERE g.id = $1;
        `,
        values: [groupId, userId],
    });
    return toJSON(result.rows[0]);
}

// ---------- Escrita ----------

// Cria o grupo e coloca o criador como Administrador.
async function create(userId, { name, description }) {
    const normalizedName = normalizeName(name);
    const normalizedDescription = normalizeDescription(description);

    const groupId = await database.transaction(async (client) => {
        const inserted = await client.query({
            text: "INSERT INTO groups (name, description, created_by) VALUES ($1, $2, $3) RETURNING id;",
            values: [normalizedName, normalizedDescription, userId],
        });
        const id = inserted.rows[0].id;
        await client.query({
            text: "INSERT INTO memberships (group_id, user_id, role) VALUES ($1, $2, $3);",
            values: [id, userId, ROLES.ADMIN],
        });
        return id;
    });

    return findForUser(userId, groupId);
}

// Edita nome e/ou descrição (Administrador; grupo não arquivado).
async function update(userId, groupId, { name, description }) {
    await authorization.requireGroupAccess(userId, groupId, { minRole: ROLES.ADMIN });

    if (name === undefined && description === undefined) {
        throw new ValidationError({ message: "Nada para alterar.", action: "Envie o nome e/ou a descrição do grupo." });
    }

    const fields = [];
    const values = [groupId];
    if (name !== undefined) {
        values.push(normalizeName(name));
        fields.push(`name = $${values.length}`);
    }
    if (description !== undefined) {
        values.push(normalizeDescription(description));
        fields.push(`description = $${values.length}`);
    }

    await database.query({
        text: `UPDATE groups SET ${fields.join(", ")}, updated_at = now() WHERE id = $1;`,
        values,
    });

    return findForUser(userId, groupId);
}

// Arquiva: o grupo fica somente leitura para todos, inclusive o Administrador.
async function archive(userId, groupId) {
    const { group } = await authorization.requireGroupAccess(userId, groupId, { minRole: ROLES.ADMIN, allowArchived: true });
    if (group.archived_at) {
        throw new ValidationError({ message: "Este grupo já está arquivado.", action: "Para editar o grupo, desarquive-o." });
    }

    await database.query({
        text: "UPDATE groups SET archived_at = now(), archived_by = $2, updated_at = now() WHERE id = $1;",
        values: [groupId, userId],
    });
    return findForUser(userId, groupId);
}

async function unarchive(userId, groupId) {
    const { group } = await authorization.requireGroupAccess(userId, groupId, { minRole: ROLES.ADMIN, allowArchived: true });
    if (!group.archived_at) {
        throw new ValidationError({ message: "Este grupo não está arquivado.", action: "Nada a fazer." });
    }

    await database.query({
        text: "UPDATE groups SET archived_at = NULL, archived_by = NULL, updated_at = now() WHERE id = $1;",
        values: [groupId],
    });
    return findForUser(userId, groupId);
}

// Manda para a lixeira (Administrador). Exige o nome do grupo digitado igual, como confirmação. Grupo arquivado
// também pode ser excluído. Convites pendentes são cancelados; as participações não mudam (a restauração devolve
// tudo como estava).
async function moveToTrash(userId, groupId, { confirmName } = {}) {
    const { group } = await authorization.requireGroupAccess(userId, groupId, { minRole: ROLES.ADMIN, allowArchived: true });

    if (typeof confirmName !== "string" || confirmName.trim() !== group.name) {
        throw new ValidationError({
            message: "O nome digitado não confere com o nome do grupo.",
            action: `Digite exatamente "${group.name}" para confirmar a exclusão.`,
        });
    }

    const row = await database.transaction(async (client) => {
        const updated = await client.query({
            text: `
                UPDATE groups SET deleted_at = now(), deleted_by = $2, updated_at = now()
                WHERE id = $1 AND deleted_at IS NULL
                RETURNING id, name, deleted_at;
            `,
            values: [groupId, userId],
        });
        await client.query({
            text: "UPDATE invitations SET status = 'revoked', updated_at = now() WHERE group_id = $1 AND status = 'pending';",
            values: [groupId],
        });
        return updated.rows[0];
    });

    if (!row) throw groupNotFound();
    return { id: row.id, name: row.name, deleted_at: row.deleted_at, purge_at: purgeAt(row.deleted_at) };
}

// ---------- Lixeira ----------

function groupNotFound() {
    return new NotFoundError({
        message: "Grupo não encontrado.",
        action: "Verifique o endereço ou peça um convite a um administrador do grupo.",
    });
}

function purgeAt(deletedAt) {
    return new Date(new Date(deletedAt).getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

function daysRemaining(deletedAt) {
    const remainingMs = purgeAt(deletedAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
}

// Grupos na lixeira (há menos de 30 dias) em que o usuário era Administrador ativo.
async function listTrash(userId) {
    const result = await database.query({
        text: `
            SELECT g.id, g.name, g.description, g.deleted_at, g.archived_at,
                   u.id AS deleted_by_id, u.username AS deleted_by_username, u.name AS deleted_by_name,
                   u.deleted_at AS deleted_by_deleted_at, u.anonymized_at AS deleted_by_anonymized_at
            FROM groups g
            JOIN memberships m
              ON m.group_id = g.id AND m.user_id = $1 AND m.role = 'admin' AND m.left_at IS NULL AND m.suspended_at IS NULL
            JOIN users u ON u.id = g.deleted_by
            WHERE g.deleted_at IS NOT NULL
              AND g.deleted_at > now() - make_interval(days => $2)
            ORDER BY g.deleted_at DESC;
        `,
        values: [userId, TRASH_RETENTION_DAYS],
    });

    return result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        archived_at: row.archived_at,
        deleted_at: row.deleted_at,
        deleted_by: user.toPublicJSON({
            id: row.deleted_by_id,
            username: row.deleted_by_username,
            name: row.deleted_by_name,
            deleted_at: row.deleted_by_deleted_at,
            anonymized_at: row.deleted_by_anonymized_at,
        }),
        purge_at: purgeAt(row.deleted_at),
        days_remaining: daysRemaining(row.deleted_at),
    }));
}

// Restaura da lixeira: qualquer Administrador ativo do grupo, em até 30 dias. Fora disso, 404.
async function restore(userId, groupId) {
    if (!isUuid(groupId)) throw groupNotFound();

    const result = await database.query({
        text: `
            UPDATE groups g SET deleted_at = NULL, deleted_by = NULL, updated_at = now()
            WHERE g.id = $1
              AND g.deleted_at IS NOT NULL
              AND g.deleted_at > now() - make_interval(days => $3)
              AND EXISTS (
                  SELECT 1 FROM memberships m
                  WHERE m.group_id = g.id AND m.user_id = $2 AND m.role = 'admin'
                    AND m.left_at IS NULL AND m.suspended_at IS NULL
              )
            RETURNING g.id;
        `,
        values: [groupId, userId, TRASH_RETENTION_DAYS],
    });

    if (result.rowCount === 0) {
        throw new NotFoundError({
            message: "Grupo não encontrado na lixeira.",
            action: "Só Administradores do grupo podem restaurá-lo, em até 30 dias após a exclusão.",
        });
    }

    return findForUser(userId, groupId);
}

// ---------- Formato público ----------

function toJSON(row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        role: row.role,
        joined_at: row.joined_at,
        archived_at: row.archived_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        members_count: row.members_count,
        open_discussions_count: row.open_discussions_count,
    };
}

const group = {
    NAME_MAX_LENGTH,
    DESCRIPTION_MAX_LENGTH,
    TRASH_RETENTION_DAYS,
    listForUser,
    findForUser,
    create,
    update,
    archive,
    unarchive,
    moveToTrash,
    listTrash,
    restore,
};

export default group;
