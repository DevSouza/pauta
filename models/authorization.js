import database from "infra/database.js";
import { ForbiddenError, NotFoundError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";

// Papéis por grupo (cumulativos): Leitor < Comentarista < Escritor < Administrador.

export const ROLES = Object.freeze({
    READER: "reader",
    COMMENTER: "commenter",
    WRITER: "writer",
    ADMIN: "admin",
});

const ROLE_ORDER = [ROLES.READER, ROLES.COMMENTER, ROLES.WRITER, ROLES.ADMIN];

export const ROLE_LABELS = Object.freeze({
    reader: "Leitor",
    commenter: "Comentarista",
    writer: "Escritor",
    admin: "Administrador",
});

export function isValidRole(role) {
    return ROLE_ORDER.includes(role);
}

// true se `role` é igual ou acima de `minRole`.
export function hasMinRole(role, minRole) {
    return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(minRole) && isValidRole(role);
}

function groupNotFound() {
    return new NotFoundError({
        message: "Grupo não encontrado.",
        action: "Verifique o endereço ou peça um convite a um administrador do grupo.",
    });
}

// Garante que `userId` é membro **ativo** de `groupId` com pelo menos `minRole`. Devolve `{ group, membership }`.
//
// - Grupo inexistente, na lixeira, ou usuário que não é membro ativo → 404 (não revela que o grupo existe).
// - Papel abaixo de `minRole` → 403.
// - Grupo arquivado e `allowArchived: false` → 403. **O padrão é false**: escritas ficam bloqueadas em grupo
//   arquivado mesmo se alguém esquecer a opção. Para leituras, passe `{ allowArchived: true }`.
// - Desarquivar é a única escrita em grupo arquivado: use `{ minRole: "admin", allowArchived: true }`.
async function requireGroupAccess(userId, groupId, { minRole = ROLES.READER, allowArchived = false } = {}) {
    if (!isUuid(groupId) || !isUuid(userId)) throw groupNotFound();

    const result = await database.query({
        text: `
            SELECT
                g.id, g.name, g.description, g.created_by, g.last_discussion_number,
                g.created_at, g.updated_at, g.archived_at, g.archived_by, g.deleted_at, g.deleted_by,
                m.role AS membership_role, m.joined_at AS membership_joined_at
            FROM groups g
            JOIN memberships m
              ON m.group_id = g.id
             AND m.user_id = $2
             AND m.left_at IS NULL
             AND m.suspended_at IS NULL
            WHERE g.id = $1 AND g.deleted_at IS NULL;
        `,
        values: [groupId, userId],
    });

    if (result.rowCount === 0) throw groupNotFound();

    const { membership_role: role, membership_joined_at: joinedAt, ...group } = result.rows[0];
    const membership = { group_id: group.id, user_id: userId, role, joined_at: joinedAt };

    if (!hasMinRole(role, minRole)) {
        throw new ForbiddenError({
            message: "Seu papel neste grupo não permite esta ação.",
            action: `É preciso ser ${ROLE_LABELS[minRole]} ou acima. Peça a um administrador do grupo.`,
        });
    }

    if (group.archived_at && !allowArchived) {
        throw new ForbiddenError({
            message: "Este grupo está arquivado e é somente leitura.",
            action: "Um administrador precisa desarquivar o grupo antes de qualquer alteração.",
        });
    }

    return { group, membership };
}

const authorization = {
    ROLES,
    ROLE_LABELS,
    isValidRole,
    hasMinRole,
    requireGroupAccess,
};

export default authorization;
