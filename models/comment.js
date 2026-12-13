import database from "infra/database.js";
import { ForbiddenError, NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authorization, { ROLES } from "models/authorization.js";
import discussion from "models/discussion.js";
import mention from "models/mention.js";
import notification from "models/notification.js";
import postReference from "models/postReference.js";
import postRevision from "models/postRevision.js";

// Comentários de uma discussão (Markdown, mesmo suporte da discussão: Mermaid incluso).
//
// Ficam na tabela `posts`, nas linhas com parent_id (a discussão é a linha com parent_id NULL):
// - parent_id = id da discussão → comentário direto na discussão;
// - parent_id = id de outro comentário → resposta a ele (cadeia de respostas, sem limite de profundidade);
// - root_id = id da discussão sempre: é por ela que o comentário herda grupo e permissões.
//
// Regras (proposta.md, seções 3.5 e 4):
// - Listar: qualquer membro ativo (inclusive com o grupo arquivado).
// - Comentar e responder: Comentarista+, discussão aberta, grupo não arquivado.
// - Editar: só o próprio autor (ainda Comentarista+), com a discussão aberta.
// - Excluir: o próprio autor com a discussão aberta, ou o Administrador do grupo (moderação, mesmo fechada).
//   Um comentário excluído que tem respostas continua na lista como "comentário excluído" (sem autor nem texto),
//   para a conversa não perder o encadeamento.
// - Grupo arquivado: tudo somente leitura.

export const CONTENT_MAX_LENGTH = 20000;
const MAX_COMMENTS_PER_DISCUSSION = 2000;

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

function canComment({ discussionRow, group, membership }) {
    return !group.archived_at && discussionRow.status === "open" && authorization.hasMinRole(membership.role, ROLES.COMMENTER);
}

function computePermissions(commentRow, context) {
    const { discussionRow, group, membership, viewerId } = context;
    const archived = Boolean(group.archived_at);
    const open = discussionRow.status === "open";
    const isAuthor = commentRow.author_id === viewerId && authorization.hasMinRole(membership.role, ROLES.COMMENTER);
    const isAdmin = membership.role === ROLES.ADMIN;

    return {
        can_edit: !archived && open && isAuthor,
        can_delete: !archived && ((open && isAuthor) || isAdmin),
        can_reply: canComment(context),
    };
}

const COMMENT_SELECT = `
    SELECT c.id, c.root_id, c.parent_id, c.author_id, c.content_md, c.created_at, c.updated_at, c.deleted_at,
           ${postRevision.STATS_SQL("c")},
           ${postReference.REFERENCES_SQL("c")},
           ${discussion.USER_COLUMNS("author", "author_user")}
    FROM posts c
    JOIN users author ON author.id = c.author_id
`;

function toJSON(row, context) {
    const base = {
        id: row.id,
        discussion_id: row.root_id,
        // Igual a discussion_id quando é comentário direto na discussão; senão, o id do comentário respondido.
        parent_id: row.parent_id,
        created_at: row.created_at,
    };

    // Excluído mas mantido por ter respostas: só o lugar na conversa, sem autor nem texto.
    if (row.deleted_at) {
        return {
            ...base,
            deleted: true,
            author: null,
            content_md: null,
            references: [],
            mentions: [],
            updated_at: null,
            edited: false,
            edited_at: null,
            revisions_count: 0,
            permissions: { can_edit: false, can_delete: false, can_reply: false },
        };
    }

    return {
        ...base,
        deleted: false,
        author: discussion.pickUser(row, "author_user"),
        content_md: row.content_md,
        references: row.reference_numbers ?? [],
        mentions: row.mentions ?? [],
        updated_at: row.updated_at,
        // Editado = tem mais de uma versão (post_revisions); o histórico sai em GET /posts/[id]/revisions.
        ...postRevision.editInfo(row),
        permissions: computePermissions(row, context),
    };
}

// Remove os excluídos que não têm nenhuma resposta visível abaixo deles (em qualquer nível).
function withoutDeadBranches(rows) {
    const children = new Map();
    for (const row of rows) {
        if (!children.has(row.parent_id)) children.set(row.parent_id, []);
        children.get(row.parent_id).push(row);
    }

    const visible = new Map();
    const isVisible = (row) => {
        if (visible.has(row.id)) return visible.get(row.id);
        visible.set(row.id, false); // protege contra ciclo (o schema já impede, mas não custa)
        const result = !row.deleted_at || (children.get(row.id) || []).some(isVisible);
        visible.set(row.id, result);
        return result;
    };

    return rows.filter(isVisible);
}

// Todos os comentários da discussão, em ordem cronológica, numa lista plana: a UI monta a árvore pelo parent_id.
async function listByDiscussion(viewerId, discussionId) {
    const { row: discussionRow, group, membership } = await discussion.loadWithAccess(viewerId, discussionId);
    const result = await database.query({
        text: `${COMMENT_SELECT} WHERE c.root_id = $1 ORDER BY c.created_at ASC, c.id ASC LIMIT ${MAX_COMMENTS_PER_DISCUSSION};`,
        values: [discussionRow.id],
    });
    const context = { discussionRow, group, membership, viewerId };
    const rows = withoutDeadBranches(result.rows);
    const contents = await mention.decodeMany(
        group.id,
        rows.map((row) => row.content_md),
    );
    return rows.map((row, index) => toJSON({ ...row, content_md: contents[index].content, mentions: contents[index].mentions }, context));
}

// Novo comentário. `parent_id` (opcional) é o comentário respondido; sem ele (ou com o id da própria discussão), o
// comentário vai direto na discussão.
async function create(viewerId, discussionId, input = {}) {
    const access = await discussion.loadWithAccess(viewerId, discussionId, { forWrite: true });
    const { row: discussionRow, membership } = access;

    if (discussionRow.status === "draft") {
        throw new ForbiddenError({ message: "Um rascunho não recebe comentários.", action: "Publique a discussão primeiro." });
    }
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

    const content = await mention.encode(access.group.id, validateContent(input.content_md));
    const requestedParent = input.parent_id ?? null;

    const commentId = await database.transaction(async (client) => {
        let parentId = discussionRow.id;

        if (requestedParent !== null && requestedParent !== discussionRow.id) {
            const parent = isUuid(requestedParent)
                ? await client.query({
                      // FOR SHARE: o comentário respondido não pode ser excluído no meio desta transação.
                      text: "SELECT id FROM posts WHERE id = $1 AND root_id = $2 AND deleted_at IS NULL FOR SHARE;",
                      values: [requestedParent, discussionRow.id],
                  })
                : { rowCount: 0 };
            if (parent.rowCount === 0) {
                throw new ValidationError({
                    message: "O comentário que você quer responder não existe mais nesta discussão.",
                    action: "Atualize a página e tente de novo.",
                });
            }
            parentId = requestedParent;
        }

        const inserted = await client.query({
            text: `
                INSERT INTO posts (group_id, parent_id, root_id, author_id, content_md)
                VALUES ($1, $2, $3, $4, $5)
                RETURNING id;
            `,
            values: [discussionRow.group_id, parentId, discussionRow.id, viewerId, content],
        });
        await postRevision.record(client, { postId: inserted.rows[0].id, editorId: viewerId, contentMd: content });
        await postReference.sync(client, { postId: inserted.rows[0].id, groupId: discussionRow.group_id, content });
        await notification.syncMentions(client, {
            postId: inserted.rows[0].id,
            groupId: discussionRow.group_id,
            actorId: viewerId,
            content,
        });
        // Comentário novo conta como atividade: a discussão sobe na lista ordenada por atualização.
        await client.query({ text: "UPDATE posts SET updated_at = now() WHERE id = $1;", values: [discussionRow.id] });
        return inserted.rows[0].id;
    });

    return findOneForViewer(viewerId, commentId);
}

// Comentário (não excluído) + contexto de acesso da discussão dele.
async function loadWithAccess(viewerId, commentId, { forWrite = false } = {}) {
    if (!isUuid(commentId)) throw commentNotFound();

    const result = await database.query({
        text: `${COMMENT_SELECT} WHERE c.id = $1 AND c.parent_id IS NOT NULL AND c.deleted_at IS NULL;`,
        values: [commentId],
    });
    if (result.rowCount === 0) throw commentNotFound();
    const commentRow = result.rows[0];

    let access;
    try {
        access = await discussion.loadWithAccess(viewerId, commentRow.root_id, { forWrite });
    } catch (error) {
        if (error instanceof NotFoundError) throw commentNotFound();
        throw error;
    }

    return { commentRow, context: { discussionRow: access.row, group: access.group, membership: access.membership, viewerId } };
}

async function findOneForViewer(viewerId, commentId) {
    const { commentRow, context } = await loadWithAccess(viewerId, commentId);
    const decoded = await mention.decode(context.group.id, commentRow.content_md);
    return toJSON({ ...commentRow, content_md: decoded.content, mentions: decoded.mentions }, context);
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

    const content = await mention.encode(context.group.id, validateContent(input.content_md), commentRow.content_md);
    const picked = postReference.parsePicked(input.picked_references);
    const references = { postId: commentRow.id, groupId: context.group.id, content, previousContent: commentRow.content_md, picked };

    // Salvar sem mudar o texto não cria versão nem marca como editado.
    if (content !== commentRow.content_md) {
        await database.transaction(async (client) => {
            await postRevision.assertBase(client, commentRow.id, input.base_revision);
            await client.query({
                text: "UPDATE posts SET content_md = $2, updated_at = now() WHERE id = $1 AND parent_id IS NOT NULL;",
                values: [commentRow.id, content],
            });
            await postRevision.record(client, { postId: commentRow.id, editorId: viewerId, contentMd: content });
            await postReference.sync(client, references);
            await notification.syncMentions(client, {
                postId: commentRow.id,
                groupId: context.group.id,
                actorId: viewerId,
                content,
                previousContent: commentRow.content_md,
            });
        });
    } else if (picked.length > 0) {
        // Escolher na lista um "#N" que já estava no texto passa a valer, sem criar versão.
        await database.transaction((client) => postReference.sync(client, references));
    }

    return findOneForViewer(viewerId, commentRow.id);
}

// Soft delete. As respostas continuam; o comentário passa a aparecer como "excluído" enquanto tiver respostas.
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
        text: "UPDATE posts SET deleted_at = now() WHERE id = $1 AND parent_id IS NOT NULL AND deleted_at IS NULL;",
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
