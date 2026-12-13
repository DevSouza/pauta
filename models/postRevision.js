import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import authorization from "models/authorization.js";
import mention from "models/mention.js";
import user from "models/user.js";

// Histórico de versões de discussões e comentários (tabela post_revisions). Cada versão é um retrato completo do post:
// a original, gravada na criação, e uma nova a cada edição que muda o texto (ou o título, nas discussões).
//
// - `record(client, ...)`: grava uma versão, dentro da transação de quem cria ou edita o post.
// - `STATS_SQL(alias)`: colunas `revisions_count` e `last_revision_at` para os SELECTs de discussão e comentário.
// - `editInfo(row)`: `{ edited, edited_at, revisions_count }` para as respostas da API.
// - `listForViewer(viewerId, postId)`: as versões, da mais recente para a original, para quem pode ver o post.

export function STATS_SQL(alias) {
    return `
        (SELECT count(*)::int FROM post_revisions rev WHERE rev.post_id = ${alias}.id) AS revisions_count,
        (SELECT max(rev.created_at) FROM post_revisions rev WHERE rev.post_id = ${alias}.id) AS last_revision_at
    `;
}

export function editInfo(row) {
    const revisionsCount = row.revisions_count ?? 0;
    const edited = revisionsCount > 1;
    return { edited, edited_at: edited ? row.last_revision_at : null, revisions_count: revisionsCount };
}

// Para quem edita a partir de uma versão (`base_revision` = revisions_count que a tela tinha): trava o post até o
// COMMIT e recusa se alguém salvou outra versão nesse meio tempo, para não apagar a edição dessa pessoa.
async function assertBase(client, postId, baseRevision) {
    if (baseRevision === undefined || baseRevision === null) return;
    await client.query({ text: "SELECT 1 FROM posts WHERE id = $1 FOR UPDATE;", values: [postId] });
    const result = await client.query({ text: "SELECT count(*)::int AS n FROM post_revisions WHERE post_id = $1;", values: [postId] });
    if (result.rows[0].n !== baseRevision) {
        throw new ValidationError({ message: "O texto foi alterado por outra pessoa.", action: "Atualize a página e tente de novo." });
    }
}

async function record(client, { postId, editorId, title = null, contentMd }) {
    await client.query({
        text: "INSERT INTO post_revisions (post_id, editor_id, title, content_md) VALUES ($1, $2, $3, $4);",
        values: [postId, editorId, title, contentMd],
    });
}

function postNotFound() {
    return new NotFoundError({
        message: "Publicação não encontrada.",
        action: "Ela pode ter sido excluída, ou você não participa mais do grupo.",
    });
}

// Versões de uma discussão ou de um comentário. Quem não é membro ativo do grupo, post excluído e comentário de
// discussão excluída recebem o mesmo 404. Leitura: vale também com o grupo arquivado.
async function listForViewer(viewerId, postId) {
    if (!isUuid(postId)) throw postNotFound();

    const postResult = await database.query({
        text: `
            SELECT p.id, p.group_id, p.parent_id,
                   ARRAY(SELECT ref.number FROM post_references ref WHERE ref.post_id = p.id) AS reference_numbers
            FROM posts p
            LEFT JOIN posts root ON root.id = p.root_id
            WHERE p.id = $1 AND p.deleted_at IS NULL AND (p.root_id IS NULL OR root.deleted_at IS NULL)
              AND (p.status IS DISTINCT FROM 'draft' OR p.author_id = $2);
        `,
        values: [postId, viewerId],
    });
    if (postResult.rowCount === 0) throw postNotFound();
    const post = postResult.rows[0];

    try {
        await authorization.requireGroupAccess(viewerId, post.group_id, { allowArchived: true });
    } catch (error) {
        if (error instanceof NotFoundError) throw postNotFound();
        throw error;
    }

    const result = await database.query({
        text: `
            SELECT r.id, r.title, r.content_md, r.created_at,
                   e.id AS editor_id, e.username AS editor_username, e.name AS editor_name,
                   e.deleted_at AS editor_deleted_at, e.anonymized_at AS editor_anonymized_at
            FROM post_revisions r
            JOIN users e ON e.id = r.editor_id
            WHERE r.post_id = $1
            ORDER BY r.created_at DESC, r.id DESC;
        `,
        values: [post.id],
    });

    const isDiscussion = post.parent_id === null;
    const contents = await mention.decodeMany(
        post.group_id,
        result.rows.map((row) => row.content_md),
    );
    return result.rows.map((row, index) => ({
        id: row.id,
        ...(isDiscussion ? { title: row.title } : {}),
        content_md: contents[index].content,
        references: post.reference_numbers,
        mentions: contents[index].mentions,
        editor: user.toPublicJSON({
            id: row.editor_id,
            username: row.editor_username,
            name: row.editor_name,
            deleted_at: row.editor_deleted_at,
            anonymized_at: row.editor_anonymized_at,
        }),
        created_at: row.created_at,
        // A última da lista (mais antiga) é a versão original.
        original: index === result.rows.length - 1,
    }));
}

const postRevision = {
    STATS_SQL,
    editInfo,
    assertBase,
    record,
    listForViewer,
};

export default postRevision;
