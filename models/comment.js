import database from "infra/database.js";
import { ForbiddenError, NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authorization, { ROLES } from "models/authorization.js";
import discussion from "models/discussion.js";

// Comentários de uma discussão (Markdown, mesmo suporte da discussão: Mermaid incluso).
// Regras (proposta.md, seções 3.5 e 4):
// - Listar: qualquer membro ativo (inclusive com o grupo arquivado).
// - Comentar: Comentarista+, discussão aberta, grupo não arquivado.
// - Editar: só o próprio autor (ainda Comentarista+), com a discussão aberta.
// - Excluir: o próprio autor com a discussão aberta, ou o Administrador do grupo (moderação, mesmo fechada).
// - Grupo arquivado: tudo somente leitura.

export const CONTENT_MAX_LENGTH = 20000;

function commentNotFound() {
    return new NotFoundError({
        message: "Comentário não encontrado.",
        action: "Ele pode ter sido excluído. Atualize a página.",
    });
}

function validateContent(content) {
    if (typeof content !== "string" || content.trim().length === 0) {
        throw new ValidationError({ message: "Escreva o comentário antes de enviar.", action: "O comentário não pode ficar vazio." });
    }
    if (content.length > CONTENT_MAX_LENGTH) {
        throw new ValidationError({
            message: `O comentário pode ter no máximo ${CONTENT_MAX_LENGTH} caracteres.`,
            action: "Divida o texto em mais de um comentário.",
        });
    }
    return content;
}

function computePermissions(commentRow, { discussionRow, group, membership, viewerId }) {
    const archived = Boolean(group.archived_at);
    const open = discussionRow.status === "open";
    const isAuthor = commentRow.author_id === viewerId && authorization.hasMinRole(membership.role, ROLES.COMMENTER);
    const isAdmin = membership.role === ROLES.ADMIN;

    return {
        can_edit: !archived && open && isAuthor,
        can_delete: !archived && ((open && isAuthor) || isAdmin),
    };
}

const COMMENT_SELECT = `
    SELECT c.id, c.discussion_id, c.author_id, c.content_md, c.created_at, c.updated_at,
           ${discussion.USER_COLUMNS("author", "author_user")}
    FROM comments c
    JOIN users author ON author.id = c.author_id
`;

function toJSON(row, context) {
    return {
        id: row.id,
        discussion_id: row.discussion_id,
        author: discussion.pickUser(row, "author_user"),
        content_md: row.content_md,
        created_at: row.created_at,
        updated_at: row.updated_at,
        // created_at e updated_at nascem iguais (mesmo now() do INSERT); só a edição muda updated_at.
        edited: new Date(row.updated_at).getTime() !== new Date(row.created_at).getTime(),
        permissions: computePermissions(row, context),
    };
}

async function listByDiscussion(viewerId, discussionId) {
    const { row: discussionRow, group, membership } = await discussion.loadWithAccess(viewerId, discussionId);
    const result = await database.query({
        text: `${COMMENT_SELECT} WHERE c.discussion_id = $1 AND c.deleted_at IS NULL ORDER BY c.created_at ASC, c.id ASC LIMIT 1000;`,
        values: [discussionRow.id],
    });
    const context = { discussionRow, group, membership, viewerId };
    return result.rows.map((row) => toJSON(row, context));
}

async function create(viewerId, discussionId, input = {}) {
    const { row: discussionRow, group, membership } = await discussion.loadWithAccess(viewerId, discussionId, { forWrite: true });

    if (discussionRow.status === "closed") {
        throw new ForbiddenError({
            message: "Esta discussão está fechada e não aceita comentários.",
            action: "Reabra a discussão para voltar a comentar.",
        });
    }
    if (!authorization.hasMinRole(membership.role, ROLES.COMMENTER)) {
        throw new ForbiddenError({
            message: "Seu papel neste grupo não permite comentar.",
            action: "É preciso ser Comentarista ou acima. Peça a um administrador do grupo.",
        });
    }

    const content = validateContent(input.content_md);

    const commentId = await database.transaction(async (client) => {
        const inserted = await client.query({
            text: "INSERT INTO comments (discussion_id, author_id, content_md) VALUES ($1, $2, $3) RETURNING id;",
            values: [discussionRow.id, viewerId, content],
        });
        // Comentário novo conta como atividade: a discussão sobe na lista ordenada por atualização.
        await client.query({ text: "UPDATE discussions SET updated_at = now() WHERE id = $1;", values: [discussionRow.id] });
        return inserted.rows[0].id;
    });

    return findOneForViewer(viewerId, commentId);
}

// Comentário (não excluído) + contexto de acesso da discussão dele.
async function loadWithAccess(viewerId, commentId, { forWrite = false } = {}) {
    if (!isUuid(commentId)) throw commentNotFound();

    const result = await database.query({
        text: `${COMMENT_SELECT} WHERE c.id = $1 AND c.deleted_at IS NULL;`,
        values: [commentId],
    });
    if (result.rowCount === 0) throw commentNotFound();
    const commentRow = result.rows[0];

    let access;
    try {
        access = await discussion.loadWithAccess(viewerId, commentRow.discussion_id, { forWrite });
    } catch (error) {
        if (error instanceof NotFoundError) throw commentNotFound();
        throw error;
    }

    return { commentRow, context: { discussionRow: access.row, group: access.group, membership: access.membership, viewerId } };
}

async function findOneForViewer(viewerId, commentId) {
    const { commentRow, context } = await loadWithAccess(viewerId, commentId);
    return toJSON(commentRow, context);
}

async function update(viewerId, commentId, input = {}) {
    const { commentRow, context } = await loadWithAccess(viewerId, commentId, { forWrite: true });
    const permissions = computePermissions(commentRow, context);

    if (context.discussionRow.status === "closed") {
        throw new ForbiddenError({
            message: "Esta discussão está fechada e é somente leitura.",
            action: "Reabra a discussão para editar comentários.",
        });
    }
    if (!permissions.can_edit) {
        throw new ForbiddenError({ message: "Você não pode editar este comentário.", action: "Só o autor do comentário pode editá-lo." });
    }

    await database.query({
        text: "UPDATE comments SET content_md = $2, updated_at = now() WHERE id = $1;",
        values: [commentRow.id, validateContent(input.content_md)],
    });

    return findOneForViewer(viewerId, commentRow.id);
}

async function remove(viewerId, commentId) {
    const { commentRow, context } = await loadWithAccess(viewerId, commentId, { forWrite: true });
    const permissions = computePermissions(commentRow, context);

    if (!permissions.can_delete) {
        throw new ForbiddenError({
            message: "Você não pode excluir este comentário.",
            action:
                context.discussionRow.status === "closed"
                    ? "A discussão está fechada. Só um Administrador do grupo pode remover comentários agora."
                    : "Só o autor do comentário ou um Administrador do grupo pode excluí-lo.",
        });
    }

    await database.query({
        text: "UPDATE comments SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL;",
        values: [commentRow.id],
    });
}

const comment = {
    CONTENT_MAX_LENGTH,
    listByDiscussion,
    create,
    findOneForViewer,
    update,
    remove,
};

export default comment;
