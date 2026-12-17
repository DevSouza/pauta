import { after } from "next/server";
import database from "infra/database.js";
import { ValidationError } from "infra/errors.js";
import webPush from "infra/webPush.js";
import { wantsPushSql } from "models/notificationTypes.js";
import user from "models/user.js";

// Notificações push (Web Push) nos aparelhos em que a pessoa ativou. Cada assinatura pertence à sessão que a criou
// (ON DELETE CASCADE): sair da conta ou perder a sessão para de mandar para aquele aparelho.

// Aparelhos por conta. Passou disso, a assinatura mais antiga sai.
const MAX_PER_USER = 20;
const KEY_REGEX = /^[A-Za-z0-9_-]+={0,2}$/;

function invalid(message) {
    return new ValidationError({ message, action: "Desative e ative de novo as notificações neste aparelho." });
}

function readSubscription(body) {
    const endpoint = body?.endpoint;
    const p256dh = body?.keys?.p256dh;
    const auth = body?.keys?.auth;

    if (typeof endpoint !== "string" || endpoint.length > 1024 || !webPush.isAllowedEndpoint(endpoint)) {
        throw invalid("O endereço de notificação do navegador não é aceito.");
    }
    if (typeof p256dh !== "string" || p256dh.length > 128 || !KEY_REGEX.test(p256dh)) throw invalid("Chave de notificação inválida.");
    if (typeof auth !== "string" || auth.length > 64 || !KEY_REGEX.test(auth)) throw invalid("Chave de notificação inválida.");

    return { endpoint, p256dh, auth };
}

// Grava (ou passa para esta sessão) a assinatura do navegador.
async function subscribe({ userId, sessionId, userAgent }, body) {
    const { endpoint, p256dh, auth } = readSubscription(body);

    return database.transaction(async (client) => {
        await client.query({
            text: `
                INSERT INTO push_subscriptions (user_id, session_id, endpoint, p256dh, auth, user_agent)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (endpoint) DO UPDATE
                   SET user_id = EXCLUDED.user_id, session_id = EXCLUDED.session_id, p256dh = EXCLUDED.p256dh,
                       auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent;
            `,
            values: [userId, sessionId, endpoint, p256dh, auth, userAgent?.slice(0, 512) ?? null],
        });
        await client.query({
            text: `
                DELETE FROM push_subscriptions WHERE id IN (
                    SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC OFFSET $2
                );
            `,
            values: [userId, MAX_PER_USER],
        });
    });
}

// Desativa neste aparelho. Só apaga assinatura da própria conta; endpoint desconhecido não é erro.
async function unsubscribe(userId, body) {
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
    await database.query({ text: "DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2;", values: [userId, endpoint] });
}

// Para cada notificação: os dados do aviso e os aparelhos de quem recebe. Só o que ainda está visível (mesma regra de
// models/notification.js), só de quem quer push daquele tipo e só sessões válidas. Lido depois do commit: se a transação desfez, não acha nada.
async function findDeliveries(notificationIds) {
    const result = await database.query({
        text: `
            SELECT n.id AS notification_id, n.type, n.post_id, p.parent_id,
                   g.id AS group_id, g.name AS group_name, d.id AS discussion_id, d.number, d.title,
                   a.id AS actor_id, a.username, a.name, a.deleted_at, a.anonymized_at,
                   s.id AS subscription_id, s.endpoint, s.p256dh, s.auth
            FROM notifications n
            JOIN posts p ON p.id = n.post_id AND p.deleted_at IS NULL
            JOIN posts d ON d.id = COALESCE(p.root_id, p.id) AND d.deleted_at IS NULL
            JOIN groups g ON g.id = p.group_id AND g.deleted_at IS NULL
            JOIN memberships m ON m.group_id = g.id AND m.user_id = n.user_id AND m.left_at IS NULL AND m.suspended_at IS NULL
            JOIN users a ON a.id = n.actor_id
            JOIN users u ON u.id = n.user_id AND u.deleted_at IS NULL
            LEFT JOIN notification_preferences np ON np.user_id = n.user_id AND np.type = n.type
            JOIN push_subscriptions s ON s.user_id = n.user_id
            JOIN sessions ss ON ss.id = s.session_id AND ss.expires_at > now()
            WHERE n.id = ANY($1::uuid[]) AND n.read_at IS NULL AND ${wantsPushSql()};
        `,
        values: [notificationIds],
    });
    return result.rows;
}

function buildPayload(row) {
    const actor = user.toPublicJSON({
        id: row.actor_id,
        username: row.username,
        name: row.name,
        deleted_at: row.deleted_at,
        anonymized_at: row.anonymized_at,
    });
    const discussion = `${row.title} #${row.number} · ${row.group_name}`;
    const texts = {
        mention: { title: `${actor.name} mencionou você`, body: `${row.parent_id ? "Em um comentário de " : ""}${discussion}` },
        assigned: { title: `${actor.name} atribuiu você a uma discussão`, body: discussion },
        new_discussion: { title: `Nova discussão de ${actor.name}`, body: discussion },
    };
    return {
        ...texts[row.type],
        url: `/grupos/${row.group_id}/discussoes/${row.discussion_id}#post-${row.post_id}`,
        tag: `${row.type}-${row.post_id}`,
        notification_id: row.notification_id,
    };
}

// Envia as notificações recém-criadas para os aparelhos. Falha num aparelho não impede os outros; assinatura que o
// serviço de push diz não existir mais é apagada.
async function deliver(notificationIds) {
    if (!webPush.isEnabled() || notificationIds.length === 0) return;

    const rows = await findDeliveries(notificationIds);
    const gone = [];

    await Promise.all(
        rows.map(async (row) => {
            try {
                const outcome = await webPush.send(row, buildPayload(row));
                if (outcome === "gone") gone.push(row.subscription_id);
            } catch (error) {
                console.error("Falha ao enviar notificação push.", error);
            }
        }),
    );

    if (gone.length > 0) {
        await database.query({ text: "DELETE FROM push_subscriptions WHERE id = ANY($1::uuid[]);", values: [gone] });
    }
}

// Agenda o envio para depois da resposta (e, portanto, depois do commit de quem criou as notificações). Fora de uma
// requisição do Next (script, teste de unidade), envia em segundo plano.
function schedule(notificationIds) {
    if (!webPush.isEnabled() || notificationIds.length === 0) return;

    const task = () => deliver(notificationIds).catch((error) => console.error("Falha ao enviar notificações push.", error));
    try {
        after(task);
    } catch {
        setTimeout(task, 0);
    }
}

const pushSubscription = { subscribe, unsubscribe, deliver, schedule };

export default pushSubscription;
