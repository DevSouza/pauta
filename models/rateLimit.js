import database from "infra/database.js";
import { TooManyRequestsError } from "infra/errors.js";

// Limite de tentativas com janela fixa, guardado no Postgres (tabela rate_limits). Uma única query por tentativa:
// INSERT ... ON CONFLICT DO UPDATE ... RETURNING count.
//
//   await rateLimit.consume(`login:ip:${getClientIp(request)}`, { limit: 20, windowSeconds: 15 * 60 });
//   await rateLimit.consume(`login:account:${login.toLowerCase()}`, { limit: 10, windowSeconds: 15 * 60 });
//
// Fora de produção, RATE_LIMIT_DISABLED=true desliga tudo (válvula de escape; os testes NÃO usam: mande um
// `x-real-ip` único por teste, ver tests/orchestrator.js).

async function consume(key, { limit, windowSeconds }) {
    if (process.env.RATE_LIMIT_DISABLED === "true" && process.env.NODE_ENV !== "production") {
        return { count: 0, remaining: limit, resetAt: null };
    }

    const windowMs = windowSeconds * 1000;
    const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
    const resetAt = new Date(windowStart.getTime() + windowMs);

    const result = await database.query({
        text: `
            INSERT INTO rate_limits (key, window_start, count)
            VALUES ($1, $2, 1)
            ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limits.count + 1
            RETURNING count;
        `,
        values: [String(key).slice(0, 200), windowStart],
    });

    const { count } = result.rows[0];

    if (count > limit) {
        throw new TooManyRequestsError({
            retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)),
        });
    }

    return { count, remaining: limit - count, resetAt };
}

// Zera os contadores de uma chave (ex.: tentativas de login de uma conta depois de um login bem-sucedido).
async function reset(key) {
    await database.query({ text: "DELETE FROM rate_limits WHERE key = $1;", values: [String(key).slice(0, 200)] });
}

// Rotina diária: apaga janelas com mais de um dia.
async function deleteExpired({ olderThanSeconds = 24 * 60 * 60 } = {}) {
    const result = await database.query({
        text: "DELETE FROM rate_limits WHERE window_start < now() - make_interval(secs => $1);",
        values: [olderThanSeconds],
    });
    return result.rowCount;
}

const rateLimit = {
    consume,
    reset,
    deleteExpired,
};

export default rateLimit;
