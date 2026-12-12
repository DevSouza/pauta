import { createHash, timingSafeEqual } from "node:crypto";
import { UnauthorizedError } from "infra/errors.js";

// Autenticação das rotas de cron. A Vercel chama a rota agendada com `Authorization: Bearer <CRON_SECRET>`
// (https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs). Sem CRON_SECRET configurado, a rota
// recusa toda chamada: nunca fica aberta por esquecimento.

function digest(value) {
    return createHash("sha256").update(String(value)).digest();
}

// Comparação em tempo constante. Os dois lados passam por SHA-256 para terem o mesmo tamanho, exigido pelo
// timingSafeEqual, sem vazar o tamanho do segredo.
function secretMatches(received, expected) {
    return timingSafeEqual(digest(received), digest(expected));
}

function assertCronRequest(request) {
    const expected = process.env.CRON_SECRET;
    const header = request.headers.get("authorization") || "";
    const received = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";

    if (!expected || !received || !secretMatches(received, expected)) {
        throw new UnauthorizedError({
            message: "Chamada de rotina agendada sem autorização.",
            action: "Envie o header Authorization: Bearer <CRON_SECRET>.",
        });
    }
}

const cron = {
    assertCronRequest,
};

export default cron;
