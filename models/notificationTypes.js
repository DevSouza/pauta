// Tipos de notificação e preferências padrão, usados por models/notification.js (quem recebe o aviso no Pauta) e
// models/pushSubscription.js (quem recebe o push).

export const TYPES = ["mention", "assigned", "new_discussion"];

// Padrões de quem nunca mexeu nas preferências (notification_preferences sem linha para o tipo). Nova discussão pode
// ser muita coisa num grupo movimentado: o push dela começa desligado.
export const DEFAULT_PREFERENCES = Object.freeze({
    mention: Object.freeze({ in_app: true, push: true }),
    assigned: Object.freeze({ in_app: true, push: true }),
    new_discussion: Object.freeze({ in_app: true, push: false }),
});

// Expressão SQL: a pessoa `userColumn` quer o aviso de `type` no canal (`in_app` ou `push`)? `type` e `channel` vêm
// sempre das constantes daqui, nunca da requisição.
export function wantsSql(userColumn, type, channel) {
    if (!TYPES.includes(type) || !["in_app", "push"].includes(channel)) throw new Error(`Preferência desconhecida: ${type}.${channel}`);
    return `COALESCE(
        (SELECT np.${channel} FROM notification_preferences np WHERE np.user_id = ${userColumn} AND np.type = '${type}'),
        ${DEFAULT_PREFERENCES[type][channel]}
    )`;
}

// A pessoa da notificação `n` quer o push? Com a preferência dela juntada como `np` (LEFT JOIN por user_id e type).
export function wantsPushSql() {
    const defaults = TYPES.map((type) => `WHEN '${type}' THEN ${DEFAULT_PREFERENCES[type].push}`).join(" ");
    return `COALESCE(np.push, CASE n.type ${defaults} ELSE false END)`;
}
