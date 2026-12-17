import database from "infra/database.js";
import { ForbiddenError, NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import { countTasks } from "lib/markdownText.js";
import authorization, { ROLES } from "models/authorization.js";
import mention from "models/mention.js";
import notification from "models/notification.js";
import postReference from "models/postReference.js";
import postRevision from "models/postRevision.js";
import tag from "models/tag.js";
import user from "models/user.js";

// Discussões (= publicação = tarefa): Markdown, número #N por grupo, status aberta/fechada e pessoas atribuídas (post_assignees).
// Ficam na tabela `posts` com parent_id NULL; os comentários são as linhas com parent_id (ver models/comment.js).
// Toda consulta de discussão filtra `parent_id IS NULL`.
// Regras de permissão:
// - Criar: Escritor+.
// - Editar título/conteúdo: autor (ainda Escritor+) ou Administrador; nunca com a discussão fechada.
// - Excluir (soft delete): autor (Escritor+) ou Administrador.
// - Atribuições, tags e datas (início/término): mesmas pessoas que fecham/reabrem, com a discussão aberta.
// - Menções são gravadas como `<@id>` (models/mention.js) e devolvidas como `@username`.
// - Fechar/reabrir e mudar as atribuições: Administrador, autor (Escritor+) ou qualquer pessoa atribuída (Comentarista+).
//   Mudar as atribuições só com a discussão aberta. Atribuídos: até MAX_ASSIGNEES membros ativos, Comentarista+.
// - Rascunho: só o autor vê, edita, exclui e publica; sem comentários, fechamento, notificações nem citações.
// - Grupo arquivado: tudo somente leitura (requireGroupAccess bloqueia escrita por padrão).

export const TITLE_MAX_LENGTH = 200;
export const CONTENT_MAX_LENGTH = 50000;
export const STATUSES = ["open", "closed"];
// Rascunho (RF-DISC-11): só o autor vê, até publicar (vira "open").
export const DRAFT = "draft";

// Máximo de pessoas atribuídas a uma discussão (mesmo limite do GitHub).
export const MAX_ASSIGNEES = 10;

// Tipos de evento do histórico (tabela post_events).
export const EVENT_TYPES = Object.freeze({ CLOSED: "closed", REOPENED: "reopened" });

const DEFAULT_PER_PAGE = 20;
const MAX_PER_PAGE = 100;

function discussionNotFound() {
    return new NotFoundError({
        message: "Discussão não encontrada.",
        action: "Verifique o endereço. A discussão pode ter sido excluída ou você não participa mais do grupo.",
    });
}

function readOnlyClosed() {
    return new ForbiddenError({
        message: "Esta discussão está fechada e é somente leitura.",
        action: "Reabra a discussão para editar ou comentar.",
    });
}

// ---------- Validação ----------

function validateTitle(title) {
    if (typeof title !== "string" || title.trim().length === 0) {
        throw new ValidationError({ message: "Informe o título da discussão.", action: "Escreva um título curto que resuma o assunto." });
    }
    const trimmed = title.trim();
    if (trimmed.length > TITLE_MAX_LENGTH) {
        throw new ValidationError({
            message: `O título pode ter no máximo ${TITLE_MAX_LENGTH} caracteres.`,
            action: "Encurte o título e coloque os detalhes no conteúdo.",
        });
    }
    return trimmed;
}

function validateContent(content) {
    if (content === undefined || content === null) return "";
    if (typeof content !== "string") {
        throw new ValidationError({ message: "O conteúdo precisa ser texto em Markdown.", action: "Envie o conteúdo como texto." });
    }
    if (content.length > CONTENT_MAX_LENGTH) {
        throw new ValidationError({
            message: `O conteúdo pode ter no máximo ${CONTENT_MAX_LENGTH} caracteres.`,
            action: "Divida o assunto em mais de uma discussão.",
        });
    }
    return content;
}

function validateStatus(status) {
    if (!STATUSES.includes(status)) {
        throw new ValidationError({ message: "Status inválido.", action: 'Use "open" (aberta) ou "closed" (fechada).' });
    }
    return status;
}

// Data "AAAA-MM-DD" ou vazia (null).
function validateDate(value, label) {
    if (value === undefined || value === null || value === "") return null;
    const parsed = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
    if (!parsed || Number.isNaN(parsed.getTime()) || !parsed.toISOString().startsWith(value) || value < "1900" || value > "2200") {
        throw new ValidationError({ message: `Data de ${label} inválida.`, action: "Use uma data válida no formato AAAA-MM-DD." });
    }
    return value;
}

function validatePeriod(input) {
    const startDate = validateDate(input.start_date, "início");
    const endDate = validateDate(input.end_date, "término");
    if (startDate && endDate && endDate < startDate) {
        throw new ValidationError({ message: "O término não pode ser antes do início.", action: "Ajuste as datas." });
    }
    return { startDate, endDate };
}

// ---------- Formato público ----------

const USER_COLUMNS = (alias, prefix) => `
    ${alias}.id AS ${prefix}_id, ${alias}.username AS ${prefix}_username, ${alias}.name AS ${prefix}_name,
    ${alias}.deleted_at AS ${prefix}_deleted_at, ${alias}.anonymized_at AS ${prefix}_anonymized_at
`;

function pickUser(row, prefix) {
    if (!row[`${prefix}_id`]) return null;
    return user.toPublicJSON({
        id: row[`${prefix}_id`],
        username: row[`${prefix}_username`],
        name: row[`${prefix}_name`],
        deleted_at: row[`${prefix}_deleted_at`],
        anonymized_at: row[`${prefix}_anonymized_at`],
    });
}

// Pessoas atribuídas (tabela post_assignees), na ordem em que foram atribuídas: `assignees_json` para a resposta e
// `assignee_ids` para as permissões.
const DISCUSSION_SELECT = `
    SELECT
        d.id, d.group_id, d.number, d.title, d.content_md, d.status, d.author_id,
        d.closed_at, d.closed_by, d.created_at, d.updated_at,
        to_char(d.start_date, 'YYYY-MM-DD') AS start_date, to_char(d.end_date, 'YYYY-MM-DD') AS end_date,
        COALESCE((
            SELECT json_agg(json_build_object('id', t.id, 'name', t.name, 'color', t.color) ORDER BY lower(t.name))
            FROM post_tags pt
            JOIN tags t ON t.id = pt.tag_id
            WHERE pt.post_id = d.id
        ), '[]'::json) AS tags_json,
        ${USER_COLUMNS("author", "author_user")},
        ${USER_COLUMNS("closer", "closer_user")},
        COALESCE((
            SELECT json_agg(
                json_build_object(
                    'id', au.id, 'username', au.username, 'name', au.name,
                    'deleted_at', au.deleted_at, 'anonymized_at', au.anonymized_at
                )
                ORDER BY pa.created_at, lower(au.name)
            )
            FROM post_assignees pa
            JOIN users au ON au.id = pa.user_id
            WHERE pa.post_id = d.id
        ), '[]'::json) AS assignees_json,
        ARRAY(SELECT pa.user_id FROM post_assignees pa WHERE pa.post_id = d.id) AS assignee_ids,
        ${postRevision.STATS_SQL("d")},
        ${postReference.REFERENCES_SQL("d")},
        (SELECT count(*)::int FROM posts c WHERE c.root_id = d.id AND c.deleted_at IS NULL) AS comments_count
    FROM posts d
    JOIN users author ON author.id = d.author_id
    LEFT JOIN users closer ON closer.id = d.closed_by
`;

function toSummaryJSON(row) {
    return {
        id: row.id,
        group_id: row.group_id,
        number: row.number,
        title: row.title,
        status: row.status,
        author: pickUser(row, "author_user"),
        assignees: (row.assignees_json ?? []).map((assignee) => user.toPublicJSON(assignee)),
        comments_count: row.comments_count,
        // Caixinhas "- [ ]" e "- [x]" do conteúdo da discussão (os comentários não contam).
        tasks: countTasks(row.content_md ?? ""),
        tags: row.tags_json ?? [],
        start_date: row.start_date,
        end_date: row.end_date,
        closed_at: row.closed_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function toDetailJSON(row, { group, membership, viewerId, events = [] }) {
    return {
        ...toSummaryJSON(row),
        content_md: row.content_md,
        // Só estas citações (#) e menções (@) viram link/destaque: as que valiam quando o texto foi escrito.
        references: row.reference_numbers ?? [],
        mentions: row.mentions ?? [],
        // Editada = tem mais de uma versão (post_revisions). updated_at não serve: muda também com comentários,
        // status e atribuições.
        ...postRevision.editInfo(row),
        // Mexer no rascunho não é "editar": o histórico começa na publicação.
        ...(row.status === DRAFT ? { edited: false, edited_at: null } : {}),
        closed_by: pickUser(row, "closer_user"),
        events,
        group: { id: group.id, name: group.name, archived: Boolean(group.archived_at) },
        viewer_role: membership.role,
        permissions: computePermissions(row, { group, membership, viewerId }),
    };
}

// ---------- Permissões ----------

function computePermissions(row, { group, membership, viewerId }) {
    const role = membership.role;
    const archived = Boolean(group.archived_at);
    const open = row.status === "open";
    if (row.status === DRAFT) {
        const own = !archived && row.author_id === viewerId && authorization.hasMinRole(role, ROLES.WRITER);
        return {
            can_edit: own,
            can_delete: own,
            can_publish: own,
            can_assign: own,
            can_change_status: false,
            can_comment: false,
            can_moderate_comments: false,
        };
    }
    const isAdmin = role === ROLES.ADMIN;
    const isAuthorWriter = row.author_id === viewerId && authorization.hasMinRole(role, ROLES.WRITER);
    const isAssignee = (row.assignee_ids ?? []).includes(viewerId) && authorization.hasMinRole(role, ROLES.COMMENTER);
    const canManage = !archived && (isAdmin || isAuthorWriter || isAssignee);

    return {
        can_edit: !archived && open && (isAdmin || isAuthorWriter),
        can_delete: !archived && (isAdmin || isAuthorWriter),
        can_change_status: canManage,
        can_assign: canManage && open,
        can_comment: !archived && open && authorization.hasMinRole(role, ROLES.COMMENTER),
        can_moderate_comments: !archived && isAdmin,
    };
}

function assertPermission(allowed, { message, action }) {
    if (!allowed) throw new ForbiddenError({ message, action });
}

// ---------- Acesso ----------

// Discussão (não excluída) + acesso do usuário ao grupo dela. Quem não pode ver o grupo recebe o mesmo 404 de uma
// discussão inexistente (não revela que ela existe). `forWrite` bloqueia grupo arquivado (403).
async function loadWithAccess(userId, discussionId, { forWrite = false, client } = {}) {
    if (!isUuid(discussionId)) throw discussionNotFound();

    const run = client ? (query) => client.query(query) : (query) => database.query(query);
    const result = await run({
        text: `${DISCUSSION_SELECT} WHERE d.id = $1 AND d.parent_id IS NULL AND d.deleted_at IS NULL;`,
        values: [discussionId],
    });
    if (result.rowCount === 0) throw discussionNotFound();
    const row = result.rows[0];
    if (row.status === DRAFT && row.author_id !== userId) throw discussionNotFound();

    let access;
    try {
        access = await authorization.requireGroupAccess(userId, row.group_id, { allowArchived: true });
    } catch (error) {
        if (error instanceof NotFoundError) throw discussionNotFound();
        throw error;
    }

    if (forWrite && access.group.archived_at) {
        throw new ForbiddenError({
            message: "Este grupo está arquivado e é somente leitura.",
            action: "Um administrador precisa desarquivar o grupo antes de qualquer alteração.",
        });
    }

    return { row, ...access };
}

// Lista de atribuídos enviada pela API: array de ids, sem repetição, no máximo MAX_ASSIGNEES. `undefined`/`null` = [].
function parseAssigneeIds(value) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) {
        throw new ValidationError({
            message: "Lista de atribuídos inválida.",
            action: "Envie `assignee_ids` como uma lista com os ids dos membros (ou uma lista vazia).",
        });
    }
    const ids = [...new Set(value)];
    if (ids.length > MAX_ASSIGNEES) {
        throw new ValidationError({
            message: `Uma discussão pode ter no máximo ${MAX_ASSIGNEES} pessoas atribuídas.`,
            action: "Remova alguém da lista antes de atribuir outra pessoa.",
        });
    }
    return ids;
}

// Atribuídos válidos: todos membros ativos (não saíram, não suspensos) do grupo, conta ativa, papel Comentarista+.
async function assertEligibleAssignees(run, groupId, assigneeIds) {
    if (assigneeIds.length === 0) return;

    const invalid = new ValidationError({
        message: "Há pessoas na lista que não podem ser atribuídas.",
        action: "Escolha membros ativos do grupo com papel de Comentarista ou acima.",
    });
    if (!assigneeIds.every(isUuid)) throw invalid;

    const result = await run({
        text: `
            SELECT m.user_id, m.role
            FROM memberships m
            JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1 AND m.user_id = ANY($2::uuid[])
              AND m.left_at IS NULL AND m.suspended_at IS NULL
              AND u.deleted_at IS NULL;
        `,
        values: [groupId, assigneeIds],
    });
    const eligible = new Set(result.rows.filter((row) => authorization.hasMinRole(row.role, ROLES.COMMENTER)).map((row) => row.user_id));
    if (!assigneeIds.every((id) => eligible.has(id))) throw invalid;
}

// ---------- Leitura ----------

function parsePositiveInt(value, fallback, { max } = {}) {
    if (value === undefined || value === null || value === "") return fallback;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1) {
        throw new ValidationError({ message: "Parâmetro de paginação inválido.", action: "Use números inteiros a partir de 1." });
    }
    return max ? Math.min(parsed, max) : parsed;
}

function parseUserFilter(value, viewerId, label) {
    if (value === undefined || value === null || value === "") return null;
    if (value === "me") return viewerId;
    if (!isUuid(value)) {
        throw new ValidationError({ message: `Filtro de ${label} inválido.`, action: 'Use o id de um usuário ou "me".' });
    }
    return value;
}

function escapeLike(text) {
    return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// Lista as discussões do grupo. Filtros (todos opcionais):
//   status: "open" | "closed" | "all" (padrão "all")
//   assignee: uuid | "me" (discussões atribuídas a essa pessoa, entre outras) | "none" (sem ninguém atribuído)
//   author: uuid | "me"
//   tag: uuid da tag
//   q: busca por texto (título e conteúdo, em português; "#12" ou "12" também casa com o número)
//   page (1+), per_page (1..100, padrão 20)
async function listByGroup(viewerId, groupId, filters = {}) {
    const { group, membership } = await authorization.requireGroupAccess(viewerId, groupId, { allowArchived: true });

    const conditions = ["d.group_id = $1", "d.parent_id IS NULL", "d.deleted_at IS NULL"];
    const values = [group.id];
    const param = (value) => {
        values.push(value);
        return `$${values.length}`;
    };

    const status = filters.status || "all";
    if (status !== "all") conditions.push(`d.status = ${param(status === DRAFT ? DRAFT : validateStatus(status))}`);
    conditions.push(`(d.status <> 'draft' OR d.author_id = ${param(viewerId)})`);

    if (filters.assignee === "none") {
        conditions.push("NOT EXISTS (SELECT 1 FROM post_assignees pa WHERE pa.post_id = d.id)");
    } else {
        const assigneeId = parseUserFilter(filters.assignee, viewerId, "atribuído");
        if (assigneeId) conditions.push(`EXISTS (SELECT 1 FROM post_assignees pa WHERE pa.post_id = d.id AND pa.user_id = ${param(assigneeId)})`);
    }

    const authorId = parseUserFilter(filters.author, viewerId, "autor");
    if (authorId) conditions.push(`d.author_id = ${param(authorId)}`);

    if (filters.tag) {
        if (!isUuid(filters.tag)) throw new ValidationError({ message: "Filtro de tag inválido.", action: "Use o id de uma tag do grupo." });
        conditions.push(`EXISTS (SELECT 1 FROM post_tags pt WHERE pt.post_id = d.id AND pt.tag_id = ${param(filters.tag)})`);
    }

    let rankSelect = "0";
    const q = typeof filters.q === "string" ? filters.q.trim().slice(0, 200) : "";
    if (q) {
        const tsQuery = param(q);
        const like = param(`%${escapeLike(q)}%`);
        const numberMatch = q.match(/^#?(\d{1,9})$/);
        const numberCondition = numberMatch ? ` OR d.number = ${param(Number(numberMatch[1]))}` : "";
        const query = `websearch_to_tsquery('portuguese', ${tsQuery})`;
        // Comentários não excluídos da discussão (índice posts_comment_search_idx).
        const matchingComments = `FROM posts c WHERE c.root_id = d.id AND c.parent_id IS NOT NULL AND c.deleted_at IS NULL AND c.search_vector @@ ${query}`;
        conditions.push(
            `(d.search_vector @@ ${query} OR d.title ILIKE ${like} ESCAPE '\\'${numberCondition} OR EXISTS (SELECT 1 ${matchingComments}))`,
        );
        // Achar na própria discussão vale mais que achar só num comentário (metade do peso do melhor comentário).
        rankSelect = `GREATEST(ts_rank(d.search_vector, ${query}), 0.5 * COALESCE((SELECT max(ts_rank(c.search_vector, ${query})) ${matchingComments}), 0))`;
    }

    const page = parsePositiveInt(filters.page, 1);
    const perPage = parsePositiveInt(filters.per_page, DEFAULT_PER_PAGE, { max: MAX_PER_PAGE });
    const orderBy = q ? "rank DESC, d.updated_at DESC, d.number DESC" : "d.updated_at DESC, d.number DESC";

    const result = await database.query({
        text: `
            ${DISCUSSION_SELECT.replace("SELECT", `SELECT count(*) OVER()::int AS total_count, ${rankSelect} AS rank,`)}
            WHERE ${conditions.join(" AND ")}
            ORDER BY ${orderBy}
            LIMIT ${param(perPage)} OFFSET ${param((page - 1) * perPage)};
        `,
        values,
    });

    const total = result.rows[0]?.total_count ?? (page === 1 ? 0 : await countByGroup(group.id, conditions, values));

    return {
        group: { id: group.id, name: group.name, archived: Boolean(group.archived_at) },
        viewer_role: membership.role,
        permissions: {
            can_create: !group.archived_at && authorization.hasMinRole(membership.role, ROLES.WRITER),
        },
        discussions: result.rows.map(toSummaryJSON),
        pagination: {
            page,
            per_page: perPage,
            total,
            total_pages: Math.max(1, Math.ceil(total / perPage)),
        },
    };
}

// Total quando a página pedida está além do fim (sem linhas para ler o count(*) OVER()).
async function countByGroup(groupId, conditions, values) {
    const usedValues = values.slice(0, values.length - 2);
    const result = await database.query({
        text: `SELECT count(*)::int AS total FROM posts d WHERE ${conditions.join(" AND ")};`,
        values: usedValues,
    });
    return result.rows[0].total;
}

async function findOneForViewer(viewerId, discussionId) {
    const { row, group, membership } = await loadWithAccess(viewerId, discussionId);
    const events = await listEvents(row.id);
    const decoded = await mention.decode(group.id, row.content_md);
    return toDetailJSON({ ...row, content_md: decoded.content, mentions: decoded.mentions }, { group, membership, viewerId, events });
}

// Histórico da discussão (fechamentos e reaberturas), em ordem cronológica, para a linha do tempo da página.
async function listEvents(discussionId) {
    const result = await database.query({
        text: `
            SELECT e.id, e.type, e.created_at, ${USER_COLUMNS("actor", "actor_user")}
            FROM post_events e
            JOIN users actor ON actor.id = e.actor_id
            WHERE e.post_id = $1
            ORDER BY e.created_at ASC, e.id ASC;
        `,
        values: [discussionId],
    });
    return result.rows.map((eventRow) => ({
        id: eventRow.id,
        type: eventRow.type,
        actor: pickUser(eventRow, "actor_user"),
        created_at: eventRow.created_at,
    }));
}

// Membros que podem ser atribuídos (ativos, Comentarista+), para a UI escolher.
async function listEligibleAssignees(viewerId, groupId) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { allowArchived: true });
    const result = await database.query({
        text: `
            SELECT m.role, ${USER_COLUMNS("u", "member")}
            FROM memberships m
            JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1
              AND m.left_at IS NULL AND m.suspended_at IS NULL
              AND u.deleted_at IS NULL
              AND m.role IN ('commenter', 'writer', 'admin')
            ORDER BY lower(u.name), lower(u.username);
        `,
        values: [group.id],
    });
    return result.rows.map((row) => ({ user: pickUser(row, "member"), role: row.role }));
}

// ---------- Escrita ----------

// Avisos de uma discussão que acabou de ser publicada (criada aberta ou rascunho publicado): menções, atribuições e,
// para o resto do grupo, a discussão nova. Nessa ordem: quem já recebeu um aviso dela não recebe o de discussão nova.
async function notifyPublished(client, { postId, groupId, actorId, content, assigneeIds }) {
    await notification.syncMentions(client, { postId, groupId, actorId, content });
    await notification.syncAssignments(client, { postId, groupId, actorId, added: assigneeIds });
    await notification.notifyNewDiscussion(client, { postId, groupId, actorId });
}

async function create(viewerId, groupId, input = {}) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { minRole: ROLES.WRITER });
    const title = validateTitle(input.title);
    const content = await mention.encode(group.id, validateContent(input.content_md));
    const tagIds = tag.parseIds(input.tag_ids);
    const { startDate, endDate } = validatePeriod(input);
    const assigneeIds = parseAssigneeIds(input.assignee_ids);
    const status = input.draft === true ? DRAFT : "open";

    const discussionId = await database.transaction(async (client) => {
        const run = (query) => client.query(query);
        await assertEligibleAssignees(run, group.id, assigneeIds);

        // Trava a linha do grupo até o COMMIT: criações simultâneas recebem números seguidos, sem repetir.
        const counter = await client.query({
            text: `
                UPDATE groups SET last_discussion_number = last_discussion_number + 1
                WHERE id = $1 AND deleted_at IS NULL AND archived_at IS NULL
                RETURNING last_discussion_number;
            `,
            values: [group.id],
        });
        if (counter.rowCount === 0) {
            throw new ForbiddenError({
                message: "Não é possível criar discussões neste grupo agora.",
                action: "O grupo foi arquivado ou excluído. Atualize a página.",
            });
        }

        const inserted = await client.query({
            text: `
                INSERT INTO posts (group_id, number, author_id, title, content_md, status, start_date, end_date)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING id;
            `,
            values: [group.id, counter.rows[0].last_discussion_number, viewerId, title, content, status, startDate, endDate],
        });
        const discussionId = inserted.rows[0].id;
        await postRevision.record(client, { postId: discussionId, editorId: viewerId, title, contentMd: content });

        if (assigneeIds.length > 0) {
            await client.query({
                text: "INSERT INTO post_assignees (post_id, user_id, assigned_by) SELECT $1, unnest($2::uuid[]), $3;",
                values: [discussionId, assigneeIds, viewerId],
            });
        }
        await postReference.sync(client, { postId: discussionId, groupId: group.id, content });
        if (status !== DRAFT) {
            await notifyPublished(client, { postId: discussionId, groupId: group.id, actorId: viewerId, content, assigneeIds });
        }
        await tag.setForPost(client, { groupId: group.id, postId: discussionId, tagIds });
        return discussionId;
    });

    return findOneForViewer(viewerId, discussionId);
}

async function update(viewerId, discussionId, input = {}) {
    const { row, group, membership } = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    const permissions = computePermissions(row, { group, membership, viewerId });

    if (row.status === "closed") throw readOnlyClosed();
    assertPermission(permissions.can_edit, {
        message: "Você não pode editar esta discussão.",
        action: "Só o autor (com papel de Escritor) ou um Administrador do grupo pode editar.",
    });

    const hasTitle = input.title !== undefined;
    const hasContent = input.content_md !== undefined;
    if (!hasTitle && !hasContent) {
        throw new ValidationError({ message: "Nada para alterar.", action: "Envie `title` e/ou `content_md`." });
    }

    const title = hasTitle ? validateTitle(input.title) : row.title;
    const content = hasContent ? await mention.encode(group.id, validateContent(input.content_md), row.content_md) : row.content_md;
    const picked = postReference.parsePicked(input.picked_references);
    const references = { postId: row.id, groupId: group.id, content, previousContent: row.content_md, picked };

    // Salvar sem mudar nada não cria versão nem marca como editada.
    if (title !== row.title || content !== row.content_md) {
        await database.transaction(async (client) => {
            await postRevision.assertBase(client, row.id, input.base_revision);
            await client.query({
                text: "UPDATE posts SET title = $2, content_md = $3, updated_at = now() WHERE id = $1 AND parent_id IS NULL;",
                values: [row.id, title, content],
            });
            await postRevision.record(client, { postId: row.id, editorId: viewerId, title, contentMd: content });
            await postReference.sync(client, references);
            if (row.status !== DRAFT) {
                await notification.syncMentions(client, {
                    postId: row.id,
                    groupId: group.id,
                    actorId: viewerId,
                    content,
                    previousContent: row.content_md,
                });
            }
        });
    } else if (picked.length > 0) {
        // Escolher na lista um "#N" que já estava no texto passa a valer, sem criar versão.
        await database.transaction((client) => postReference.sync(client, references));
    }

    return findOneForViewer(viewerId, row.id);
}

async function remove(viewerId, discussionId) {
    const { row, group, membership } = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    const permissions = computePermissions(row, { group, membership, viewerId });
    assertPermission(permissions.can_delete, {
        message: "Você não pode excluir esta discussão.",
        action: "Só o autor (com papel de Escritor) ou um Administrador do grupo pode excluir.",
    });

    await database.query({
        text: "UPDATE posts SET deleted_at = now() WHERE id = $1 AND parent_id IS NULL AND deleted_at IS NULL;",
        values: [row.id],
    });
}

async function setStatus(viewerId, discussionId, status) {
    validateStatus(status);
    const { row, group, membership } = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    if (row.status === DRAFT) {
        throw new ValidationError({ message: "Um rascunho não pode ser fechado.", action: "Publique a discussão primeiro." });
    }
    const permissions = computePermissions(row, { group, membership, viewerId });
    assertPermission(permissions.can_change_status, {
        message: status === "closed" ? "Você não pode fechar esta discussão." : "Você não pode reabrir esta discussão.",
        action: "Só o Administrador do grupo, o autor (Escritor) ou quem está atribuído à discussão pode fazer isso.",
    });

    if (row.status !== status) {
        await database.transaction(async (client) => {
            // `status <> $2`: se duas pessoas fecharem ao mesmo tempo, só a primeira muda o status e gera o evento.
            const changed = await client.query({
                text: `
                    UPDATE posts
                    SET status = $2::varchar,
                        closed_at = CASE WHEN $2::varchar = 'closed' THEN now() ELSE NULL END,
                        closed_by = CASE WHEN $2::varchar = 'closed' THEN $3::uuid ELSE NULL END,
                        updated_at = now()
                    WHERE id = $1 AND parent_id IS NULL AND status <> $2::varchar;
                `,
                values: [row.id, status, viewerId],
            });
            if (changed.rowCount === 0) return;

            await client.query({
                text: "INSERT INTO post_events (post_id, actor_id, type) VALUES ($1, $2, $3);",
                values: [row.id, viewerId, status === "closed" ? EVENT_TYPES.CLOSED : EVENT_TYPES.REOPENED],
            });
        });
    }

    return findOneForViewer(viewerId, row.id);
}

// Define a lista completa de atribuídos (substitui a anterior; lista vazia remove todos). Quem continua na lista
// mantém a data e o autor da atribuição original.
async function setAssignees(viewerId, discussionId, rawAssigneeIds) {
    if (rawAssigneeIds === undefined || rawAssigneeIds === null) {
        throw new ValidationError({
            message: "Informe quem deve ficar atribuído.",
            action: "Envie `assignee_ids` com a lista completa de ids (lista vazia para remover todos).",
        });
    }
    const assigneeIds = parseAssigneeIds(rawAssigneeIds);

    const { row, group, membership } = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    if (row.status === "closed") throw readOnlyClosed();

    const permissions = computePermissions(row, { group, membership, viewerId });
    assertPermission(permissions.can_assign, {
        message: "Você não pode mudar as atribuições desta discussão.",
        action: "Só o Administrador do grupo, o autor (Escritor) ou quem já está atribuído pode fazer isso.",
    });

    await database.transaction(async (client) => {
        await assertEligibleAssignees((query) => client.query(query), group.id, assigneeIds);
        await client.query({
            text: "DELETE FROM post_assignees WHERE post_id = $1 AND NOT (user_id = ANY($2::uuid[]));",
            values: [row.id, assigneeIds],
        });
        if (assigneeIds.length > 0) {
            await client.query({
                text: `
                    INSERT INTO post_assignees (post_id, user_id, assigned_by)
                    SELECT $1, unnest($2::uuid[]), $3
                    ON CONFLICT (post_id, user_id) DO NOTHING;
                `,
                values: [row.id, assigneeIds, viewerId],
            });
        }
        await client.query({ text: "UPDATE posts SET updated_at = now() WHERE id = $1 AND parent_id IS NULL;", values: [row.id] });
        // Rascunho só avisa ao ser publicado.
        if (row.status !== DRAFT) {
            const previous = row.assignee_ids ?? [];
            await notification.syncAssignments(client, {
                postId: row.id,
                groupId: group.id,
                actorId: viewerId,
                added: assigneeIds.filter((id) => !previous.includes(id)),
                removed: previous.filter((id) => !assigneeIds.includes(id)),
            });
        }
    });

    return findOneForViewer(viewerId, row.id);
}

// Lista completa de tags da discussão (substitui a anterior; vazia remove todas).
async function setTags(viewerId, discussionId, rawTagIds) {
    if (rawTagIds === undefined || rawTagIds === null) {
        throw new ValidationError({ message: "Informe as tags.", action: "Envie `tag_ids` com a lista completa (vazia para remover)." });
    }
    const tagIds = tag.parseIds(rawTagIds);
    const { row, group } = await loadForManaging(viewerId, discussionId, "as tags");

    await database.transaction(async (client) => {
        await tag.setForPost(client, { groupId: group.id, postId: row.id, tagIds });
        await client.query({ text: "UPDATE posts SET updated_at = now() WHERE id = $1 AND parent_id IS NULL;", values: [row.id] });
    });

    return findOneForViewer(viewerId, row.id);
}

// Data de início e de término (as duas vão no corpo; null ou vazio limpa).
async function setDates(viewerId, discussionId, input = {}) {
    if (input.start_date === undefined || input.end_date === undefined) {
        throw new ValidationError({ message: "Informe as datas.", action: "Envie `start_date` e `end_date` (null para limpar)." });
    }
    const { startDate, endDate } = validatePeriod(input);
    const { row } = await loadForManaging(viewerId, discussionId, "as datas");

    await database.query({
        text: "UPDATE posts SET start_date = $2, end_date = $3, updated_at = now() WHERE id = $1 AND parent_id IS NULL;",
        values: [row.id, startDate, endDate],
    });

    return findOneForViewer(viewerId, row.id);
}

// Discussão aberta que o usuário pode organizar (atribuições, tags, datas).
async function loadForManaging(viewerId, discussionId, what) {
    const access = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    if (access.row.status === "closed") throw readOnlyClosed();
    assertPermission(computePermissions(access.row, { ...access, viewerId }).can_assign, {
        message: `Você não pode mudar ${what} desta discussão.`,
        action: "Só o Administrador do grupo, o autor (Escritor) ou quem está atribuído pode fazer isso.",
    });
    return access;
}

// Publica um rascunho. A discussão "nasce" agora: data de criação, histórico de versões e menções começam aqui.
async function publish(viewerId, discussionId) {
    const { row, group, membership } = await loadWithAccess(viewerId, discussionId, { forWrite: true });
    if (row.status !== DRAFT) {
        throw new ValidationError({ message: "Esta discussão já foi publicada.", action: "Atualize a página." });
    }
    assertPermission(computePermissions(row, { group, membership, viewerId }).can_publish, {
        message: "Você não pode publicar este rascunho.",
        action: "É preciso ser Escritor ou acima no grupo.",
    });

    await database.transaction(async (client) => {
        // `status = 'draft'` no UPDATE: publicar duas vezes ao mesmo tempo não duplica o histórico nem os avisos.
        const published = await client.query({
            text: `
                UPDATE posts SET status = 'open', created_at = now(), updated_at = now()
                WHERE id = $1 AND parent_id IS NULL AND status = 'draft'
                RETURNING title, content_md;
            `,
            values: [row.id],
        });
        if (published.rowCount === 0) return;
        const { title, content_md: content } = published.rows[0];

        await client.query({ text: "DELETE FROM post_revisions WHERE post_id = $1;", values: [row.id] });
        await postRevision.record(client, { postId: row.id, editorId: viewerId, title, contentMd: content });
        await notifyPublished(client, { postId: row.id, groupId: group.id, actorId: viewerId, content, assigneeIds: row.assignee_ids ?? [] });
    });

    return findOneForViewer(viewerId, row.id);
}

const discussion = {
    TITLE_MAX_LENGTH,
    CONTENT_MAX_LENGTH,
    STATUSES,
    EVENT_TYPES,
    MAX_ASSIGNEES,
    loadWithAccess,
    computePermissions,
    pickUser,
    USER_COLUMNS,
    listByGroup,
    listEligibleAssignees,
    findOneForViewer,
    create,
    update,
    remove,
    setStatus,
    setAssignees,
    setTags,
    setDates,
    publish,
};

export default discussion;
