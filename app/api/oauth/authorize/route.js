import controller from "infra/controller.js";
import email from "infra/email.js";
import { getClientIp } from "infra/validation.js";
import oauth from "models/oauth.js";
import rateLimit from "models/rateLimit.js";

// Início do OAuth, aberto no navegador da pessoa. Valida o pedido, guarda e manda para a tela /autorizar/[id] (um
// caminho curto, que sobrevive ao login via `?next=`).
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request) => {
    await rateLimit.consume(`oauth-authorize:ip:${getClientIp(request)}`, { limit: 60, windowSeconds: 15 * 60 });
    const result = await oauth.startAuthorization(Object.fromEntries(request.nextUrl.searchParams));

    // Cliente ou redirect_uri inválidos: a tela mostra o erro, sem redirecionar para o endereço recebido.
    const location = result?.redirect ?? email.appUrl(`/autorizar/${result?.authorizationId ?? "invalido"}`);
    return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });
});
