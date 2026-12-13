import database from "infra/database.js";
import oauth from "models/oauth.js";
import rateLimit from "models/rateLimit.js";
import session from "models/session.js";

// Rotinas de manutenção, rodadas uma vez por dia pelo cron da Vercel (GET /api/v1/cron/daily, ver vercel.json).
// Todas são idempotentes: rodar duas vezes no mesmo dia não muda nada na segunda vez.

// Prazo de reativação de conta e de restauração de grupo da lixeira (proposta.md: RF-PERF-06 e RF-GRP-03b).
export const RETENTION_DAYS = 30;

// Contas desativadas há 30 dias ou mais: e-mail, username e hash da senha viram NULL (os índices únicos só valem
// para contas não anonimizadas, então o e-mail e o username ficam livres), o nome vira "Usuário removido" e a
// participação nos grupos é encerrada de vez. O conteúdo (discussões, comentários) continua apontando para o `id`.
async function anonymizeDeactivatedAccounts() {
    return database.transaction(async (client) => {
        const anonymized = await client.query({
            text: `
                UPDATE users
                   SET email = NULL,
                       username = NULL,
                       password_hash = NULL,
                       name = 'Usuário removido',
                       email_verified_at = NULL,
                       anonymized_at = now(),
                       updated_at = now()
                 WHERE id IN (
                       SELECT id FROM users
                        WHERE deleted_at IS NOT NULL
                          AND anonymized_at IS NULL
                          AND deleted_at <= now() - make_interval(days => $1)
                        FOR UPDATE SKIP LOCKED
                 )
                RETURNING id;
            `,
            values: [RETENTION_DAYS],
        });

        const userIds = anonymized.rows.map((row) => row.id);
        if (userIds.length === 0) return 0;

        // Participações (suspensas desde a desativação) encerradas de vez.
        await client.query({
            text: `
                UPDATE memberships
                   SET left_at = now(), suspended_at = NULL, updated_at = now()
                 WHERE user_id = ANY($1::uuid[]) AND left_at IS NULL;
            `,
            values: [userIds],
        });
        // A desativação já tira as atribuições da pessoa; repetido aqui por segurança (dado antigo ou corrida).
        await client.query({
            text: "DELETE FROM post_assignees WHERE user_id = ANY($1::uuid[]);",
            values: [userIds],
        });
        // Nada que permita voltar a usar a conta: sessões, links de e-mail e aplicativos conectados.
        await oauth.revokeAllByUserIds(userIds, { executor: client });
        await client.query({ text: "DELETE FROM sessions WHERE user_id = ANY($1::uuid[]);", values: [userIds] });
        await client.query({ text: "DELETE FROM auth_tokens WHERE user_id = ANY($1::uuid[]);", values: [userIds] });

        return userIds.length;
    });
}

// Grupos na lixeira há 30 dias ou mais: apagados de vez. As FKs com ON DELETE CASCADE levam participações, convites,
// discussões e comentários.
async function purgeDeletedGroups() {
    const result = await database.query({
        text: "DELETE FROM groups WHERE deleted_at IS NOT NULL AND deleted_at <= now() - make_interval(days => $1);",
        values: [RETENTION_DAYS],
    });
    return result.rowCount;
}

// Convites pendentes com prazo vencido viram `expired`. A API já trata o convite vencido como expirado antes disso;
// a rotina só deixa o estado do banco coerente (listas e o índice de "um pendente por e-mail").
async function expireInvitations() {
    const result = await database.query(`
        UPDATE invitations SET status = 'expired', updated_at = now()
         WHERE status = 'pending' AND expires_at <= now();
    `);
    return result.rowCount;
}

// Links de e-mail (confirmação, recuperação de senha, troca de e-mail) vencidos ou usados há mais de um dia.
async function deleteStaleAuthTokens() {
    const result = await database.query(`
        DELETE FROM auth_tokens
         WHERE expires_at <= now() - interval '1 day'
            OR used_at <= now() - interval '1 day';
    `);
    return result.rowCount;
}

// Todas as rotinas, em sequência. Uma falha não impede as seguintes: o resultado diz o que deu certo e o que falhou.
async function runDaily() {
    const tasks = {
        anonymized_accounts: anonymizeDeactivatedAccounts,
        purged_groups: purgeDeletedGroups,
        expired_invitations: expireInvitations,
        deleted_sessions: () => session.deleteExpired(),
        deleted_auth_tokens: deleteStaleAuthTokens,
        deleted_oauth_tokens: () => oauth.deleteExpired(),
        deleted_rate_limit_windows: () => rateLimit.deleteExpired(),
    };

    const results = {};
    const errors = {};

    for (const [name, task] of Object.entries(tasks)) {
        try {
            results[name] = await task();
        } catch (error) {
            console.error(`[cron] rotina "${name}" falhou`, error);
            errors[name] = "falhou";
        }
    }

    return { results, errors };
}

const maintenance = {
    RETENTION_DAYS,
    anonymizeDeactivatedAccounts,
    purgeDeletedGroups,
    expireInvitations,
    deleteStaleAuthTokens,
    runDaily,
};

export default maintenance;
