import database from "infra/database.js";
import { NotFoundError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import pushSubscription from "models/pushSubscription.js";
import user from "models/user.js";

// Notificações de menção. Cria quem passou a ser mencionado num texto (`<@id>` que não estava na versão anterior),
// menos o próprio autor, e manda push para os aparelhos em que a pessoa ativou. Só aparecem para quem continua membro ativo do grupo, com a publicação ainda existindo.

const TOKEN_REGEX = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;
const LIMIT = 50;

function mentionedIds(content) {
    return new Set([...(content ?? "").matchAll(TOKEN_REGEX)].map((match) => match[1]));
}

// Chamada dentro da transação que grava o texto (já com os tokens).
async function syncMentions(client, { postId, groupId, actorId, content, previousContent = "" }) {
    const current = mentionedIds(content);
    const previous = mentionedIds(previousContent);
    const added = [...current].filter((id) => !previous.has(id) && id !== actorId);

    // Quem saiu do texto antes de ler não precisa mais do aviso.
    await client.query({
        text: "DELETE FROM notifications WHERE post_id = $1 AND read_at IS NULL AND NOT (user_id = ANY($2::uuid[]));",
        values: [postId, [...current]],
    });
    if (added.length > 0) {
        const inserted = await client.query({
            text: `
                INSERT INTO notifications (user_id, actor_id, post_id)
                SELECT m.user_id, $1, $2 FROM memberships m
                WHERE m.group_id = $3 AND m.user_id = ANY($4::uuid[]) AND m.left_at IS NULL AND m.suspended_at IS NULL
                ON CONFLICT (user_id, post_id, type) DO NOTHING
                RETURNING id;
            `,
            values: [actorId, postId, groupId, added],
        });
        // O push sai depois da resposta: só o que foi de fato gravado (commit) chega aos aparelhos.
        pushSubscription.schedule(inserted.rows.map((row) => row.id));
    }
}

const VISIBLE_FROM = `
    FROM notifications n
    JOIN posts p ON p.id = n.post_id AND p.deleted_at IS NULL
    JOIN posts d ON d.id = COALESCE(p.root_id, p.id) AND d.deleted_at IS NULL
    JOIN groups g ON g.id = p.group_id AND g.deleted_at IS NULL
    JOIN memberships m ON m.group_id = g.id AND m.user_id = n.user_id AND m.left_at IS NULL AND m.suspended_at IS NULL
    JOIN users a ON a.id = n.actor_id
    WHERE n.user_id = $1
`;

// { unread, notifications: [...] } — as mais recentes primeiro.
async function list(userId) {
    const result = await database.query({
        text: `
            SELECT n.id, n.created_at, n.read_at, n.post_id, p.parent_id,
                   g.id AS group_id, g.name AS group_name, d.id AS discussion_id, d.number, d.title,
                   a.id AS actor_id, a.username, a.name, a.deleted_at, a.anonymized_at
            ${VISIBLE_FROM}
            ORDER BY n.created_at DESC, n.id
            LIMIT ${LIMIT};
        `,
        values: [userId],
    });
    const count = await database.query({ text: `SELECT count(*)::int AS n ${VISIBLE_FROM} AND n.read_at IS NULL;`, values: [userId] });

    return {
        unread: count.rows[0].n,
        notifications: result.rows.map((row) => ({
            id: row.id,
            type: "mention",
            post_id: row.post_id,
            in_comment: row.parent_id !== null,
            created_at: row.created_at,
            read_at: row.read_at,
            actor: user.toPublicJSON({
                id: row.actor_id,
                username: row.username,
                name: row.name,
                deleted_at: row.deleted_at,
                anonymized_at: row.anonymized_at,
            }),
            group: { id: row.group_id, name: row.group_name },
            discussion: { id: row.discussion_id, number: row.number, title: row.title },
        })),
    };
}

async function markRead(userId, notificationId) {
    const result = isUuid(notificationId)
        ? await database.query({
              text: "UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2;",
              values: [notificationId, userId],
          })
        : { rowCount: 0 };
    if (result.rowCount === 0) {
        throw new NotFoundError({ message: "Notificação não encontrada.", action: "Atualize a página." });
    }
}

async function markAllRead(userId) {
    await database.query({ text: "UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL;", values: [userId] });
}

const notification = { syncMentions, list, markRead, markAllRead };

export default notification;
