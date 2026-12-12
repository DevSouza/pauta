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

// IP do cliente para rate limit e registro de sessões. Na Vercel, `x-real-ip` e `x-forwarded-for` são definidos
// pela própria plataforma (o valor enviado pelo cliente é sobrescrito). Em desenvolvimento e nos testes, o cliente
// pode mandar `x-real-ip` para simular IPs diferentes.
export function getClientIp(request) {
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
