import webpush from "web-push";

// Envio de Web Push (RFC 8030/8291/8292). A biblioteca `web-push` só monta a requisição (corpo criptografado para o
// navegador e o cabeçalho VAPID assinado); quem envia é o `fetch`, sem seguir redirecionamentos e com prazo curto.
//
// Chaves VAPID (geradas uma vez: `npx web-push generate-vapid-keys`):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT (mailto: ou https: de contato, exigido pelos serviços de push).
// Sem elas o push fica desligado: a API devolve `public_key: null` e a tela não oferece ativar.

const TIMEOUT_MS = 10_000;
// Aviso de menção perde o sentido depois de um dia com o aparelho desligado.
const TTL_SECONDS = 24 * 60 * 60;

// Serviços de push dos navegadores. O endpoint vem do navegador do usuário: só estes destinos são aceitos, para o
// servidor nunca ser usado para chamar um endereço qualquer (SSRF).
const ALLOWED_HOST_SUFFIXES = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

function config() {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;
    if (!publicKey || !privateKey || !subject) return null;
    return { publicKey, privateKey, subject };
}

function isEnabled() {
    return config() !== null;
}

function publicKey() {
    return config()?.publicKey ?? null;
}

// Só nos testes: o servidor fake de push do Jest (http://127.0.0.1:<porta>). Nunca vale em produção.
function testOrigin() {
    if (process.env.NODE_ENV === "production") return null;
    return process.env.PUSH_TEST_ORIGIN || null;
}

function isAllowedEndpoint(endpoint) {
    let url;
    try {
        url = new URL(endpoint);
    } catch {
        return false;
    }
    if (testOrigin() && url.origin === testOrigin()) return true;
    if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

// Envia `payload` (objeto, vai como JSON) para uma assinatura { endpoint, p256dh, auth }.
// Devolve "sent", "gone" (assinatura não existe mais: apague) ou lança erro (falha temporária).
async function send(subscription, payload) {
    const vapid = config();
    if (!vapid) throw new Error("Web Push sem chaves VAPID.");
    if (!isAllowedEndpoint(subscription.endpoint)) return "gone";

    const details = webpush.generateRequestDetails(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        JSON.stringify(payload),
        { vapidDetails: vapid, TTL: TTL_SECONDS, urgency: "high" },
    );

    // O fetch calcula o Content-Length sozinho.
    const { "Content-Length": _contentLength, ...headers } = details.headers;
    const response = await fetch(details.endpoint, {
        method: details.method,
        headers,
        body: details.body,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (response.status === 404 || response.status === 410) return "gone";
    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`Serviço de push respondeu ${response.status}: ${detail.slice(0, 200)}`);
    }
    return "sent";
}

const webPush = { isEnabled, publicKey, isAllowedEndpoint, send };

export default webPush;
