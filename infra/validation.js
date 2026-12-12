import { NotFoundError } from "infra/errors.js";

// Validações pequenas e reaproveitáveis. A validação de cada recurso (tamanhos, formatos) fica no model dele.

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
    return typeof value === "string" && UUID_REGEX.test(value);
}

// Ids que chegam pela URL: um valor que não é UUID nunca existe no banco, então vira 404 (e não um erro 22P02 do
// Postgres, que database.query transformaria em 503).
export function assertUuid(value, { message, action } = {}) {
    if (!isUuid(value)) {
        throw new NotFoundError({ message, action });
    }
    return value;
}

// IP do cliente para rate limit e registro de sessões.
//
// `x-real-ip` e `x-forwarded-for` só são confiáveis quando um proxy na frente do app os sobrescreve. A Vercel faz
// isso (o valor enviado pelo cliente é descartado), então lá eles valem sempre (`VERCEL=1`, definido pela própria
// plataforma). Em qualquer outro lugar, só com `TRUST_PROXY_HEADERS=true` (desenvolvimento e testes, que mandam
// `x-real-ip` para simular IPs diferentes; ou um proxy próprio que sobrescreva os headers). Sem isso, um cliente
// poderia trocar de "IP" a cada tentativa e escapar do rate limit por IP; aí todos caem em "unknown" (os limites por
// conta e por e-mail continuam valendo).
function proxyHeadersTrusted() {
    return process.env.VERCEL === "1" || process.env.TRUST_PROXY_HEADERS === "true";
}

export function getClientIp(request) {
    if (!proxyHeadersTrusted()) return "unknown";

    const realIp = request.headers.get("x-real-ip");
    if (realIp) return realIp.trim().slice(0, 64);

    const forwardedFor = request.headers.get("x-forwarded-for");
    if (forwardedFor) return forwardedFor.split(",")[0].trim().slice(0, 64);

    return "unknown";
}

const validation = {
    isUuid,
    assertUuid,
    getClientIp,
};

export default validation;
