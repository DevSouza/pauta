import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import pushSubscription from "models/pushSubscription.js";
import { DEFAULT_PREFERENCES, TYPES, wantsSql as wants } from "models/notificationTypes.js";
import user from "models/user.js";

// Notificações do usuário. Três tipos:
// - mention: passou a ser mencionado (`<@id>` que não estava na versão anterior) numa discussão ou comentário;
// - assigned: foi atribuído a uma discussão publicada;
// - new_discussion: uma discussão foi publicada num grupo de que participa.
// Ninguém é avisado do que ele mesmo fez, e cada pessoa escolhe por tipo se quer o aviso no Pauta e o push nos
// aparelhos (notification_preferences; sem linha, valem os padrões de models/notificationTypes.js). Só aparecem para quem continua membro
// ativo do grupo, com a publicação ainda existindo.

const LIMIT = 50;
const TOKEN_REGEX = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;

// Membro ativo do grupo $3 (alias `m` de memberships).
const ACTIVE_MEMBER = `m.group_id = $3 AND m.left_at IS NULL AND m.suspended_at IS NULL`;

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
        text: "DELETE FROM notifications WHERE post_id = $1 AND type = 'mention' AND read_at IS NULL AND NOT (user_id = ANY($2::uuid[]));",
        values: [postId, [...current]],
    });
    if (added.length > 0) {
        const inserted = await client.query({
            text: `
                INSERT INTO notifications (user_id, actor_id, post_id, type)
                SELECT m.user_id, $1, $2, 'mention' FROM memberships m
                WHERE ${ACTIVE_MEMBER} AND m.user_id = ANY($4::uuid[]) AND ${wants("m.user_id", "mention", "in_app")}
                ON CONFLICT (user_id, post_id, type) DO NOTHING
                RETURNING id;
            `,
            values: [actorId, postId, groupId, added],
        });
        // O push sai depois da resposta: só o que foi de fato gravado (commit) chega aos aparelhos.
        pushSubscription.schedule(inserted.rows.map((row) => row.id));
    }
}

// Atribuições de uma discussão publicada mudaram: avisa quem entrou (menos quem atribuiu) e apaga o aviso ainda não
// lido de quem saiu. Atribuir de novo quem já tinha sido avisado antes volta a avisar.
async function syncAssignments(client, { postId, groupId, actorId, added = [], removed = [] }) {
    if (removed.length > 0) {
        await client.query({
            text: "DELETE FROM notifications WHERE post_id = $1 AND type = 'assigned' AND read_at IS NULL AND user_id = ANY($2::uuid[]);",
            values: [postId, removed],
        });
    }
    const targets = added.filter((id) => id !== actorId);
    if (targets.length === 0) return;

    const inserted = await client.query({
        text: `
            INSERT INTO notifications (user_id, actor_id, post_id, type)
            SELECT m.user_id, $1, $2, 'assigned' FROM memberships m
            WHERE ${ACTIVE_MEMBER} AND m.user_id = ANY($4::uuid[]) AND ${wants("m.user_id", "assigned", "in_app")}
            ON CONFLICT (user_id, post_id, type) DO UPDATE SET actor_id = EXCLUDED.actor_id, created_at = now(), read_at = NULL
            RETURNING id;
        `,
        values: [actorId, postId, groupId, targets],
    });
    pushSubscription.schedule(inserted.rows.map((row) => row.id));
}

// Discussão publicada: avisa os membros ativos do grupo, menos o autor. Chamar depois de syncMentions e
// syncAssignments: quem já foi avisado desta discussão (menção ou atribuição) não recebe um segundo aviso.
async function notifyNewDiscussion(client, { postId, groupId, actorId }) {
    const inserted = await client.query({
        text: `
            INSERT INTO notifications (user_id, actor_id, post_id, type)
            SELECT m.user_id, $1, $2, 'new_discussion' FROM memberships m
            WHERE ${ACTIVE_MEMBER} AND m.user_id <> $1 AND ${wants("m.user_id", "new_discussion", "in_app")}
              AND NOT EXISTS (SELECT 1 FROM notifications o WHERE o.post_id = $2 AND o.user_id = m.user_id)
            ON CONFLICT (user_id, post_id, type) DO NOTHING
            RETURNING id;
        `,
        values: [actorId, postId, groupId],
    });
    pushSubscription.schedule(inserted.rows.map((row) => row.id));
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
            SELECT n.id, n.type, n.created_at, n.read_at, n.post_id, p.parent_id,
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
            type: row.type,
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

// ---------- Preferências ----------

// { mention: { in_app, push }, assigned: {...}, new_discussion: {...} }, com os padrões onde a pessoa não mexeu.
async function getPreferences(userId) {
    const result = await database.query({
        text: "SELECT type, in_app, push FROM notification_preferences WHERE user_id = $1;",
        values: [userId],
    });
    const saved = Object.fromEntries(result.rows.map((row) => [row.type, { in_app: row.in_app, push: row.push }]));
    return Object.fromEntries(TYPES.map((type) => [type, saved[type] ?? { ...DEFAULT_PREFERENCES[type] }]));
}

function invalidPreferences(message) {
    return new ValidationError({
        message,
        action: `Envie { "${TYPES[0]}": { "in_app": true, "push": false } }, com um ou mais destes tipos: ${TYPES.join(", ")}.`,
    });
}

// Corpo: um ou mais tipos com `in_app` e/ou `push` (booleanos). O que não vier continua como está. Push sem o aviso
// no Pauta não existe: desligar `in_app` desliga o push. Devolve as preferências completas.
async function updatePreferences(userId, body) {
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
        throw invalidPreferences("Informe as preferências de notificação.");
    }
    const unknown = Object.keys(body).filter((type) => !TYPES.includes(type));
    if (unknown.length > 0) throw invalidPreferences(`Tipo de notificação desconhecido: ${unknown.join(", ")}.`);

    const current = await getPreferences(userId);
    const changes = Object.entries(body).map(([type, value]) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidPreferences(`Preferência inválida para ${type}.`);
        for (const channel of ["in_app", "push"]) {
            if (value[channel] !== undefined && typeof value[channel] !== "boolean") {
                throw invalidPreferences(`\`${type}.${channel}\` deve ser true ou false.`);
            }
        }
        const inApp = value.in_app ?? current[type].in_app;
        const push = inApp && (value.push ?? current[type].push);
        return { type, inApp, push };
    });

    await database.transaction(async (client) => {
        for (const { type, inApp, push } of changes) {
            await client.query({
                text: `
                    INSERT INTO notification_preferences (user_id, type, in_app, push) VALUES ($1, $2, $3, $4)
                    ON CONFLICT (user_id, type) DO UPDATE SET in_app = EXCLUDED.in_app, push = EXCLUDED.push, updated_at = now();
                `,
                values: [userId, type, inApp, push],
            });
        }
    });

    return getPreferences(userId);
}

const notification = {
    TYPES,
    DEFAULT_PREFERENCES,
    syncMentions,
    syncAssignments,
    notifyNewDiscussion,
    list,
    markRead,
    markAllRead,
    getPreferences,
    updatePreferences,
};

export default notification;
