import crypto from "node:crypto";
import http from "node:http";

// Serviço de push fake para os testes: faz o papel do FCM/Mozilla/Apple. Escuta em PUSH_TEST_ORIGIN (o next dev do
// slot só aceita esse endereço fora dos serviços reais) e guarda o que recebe, já descriptografado como o navegador
// faria (RFC 8291, aes128gcm).
//
//   const push = await startPushServer();
//   const device = push.createDevice();            // "navegador": endpoint + chaves
//   POST /api/v1/push-subscriptions com device.subscription
//   const [message] = await push.waitFor(device, 1); // { payload, headers }
//   await push.close();

function hkdf(ikm, salt, info, length) {
    return Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, length));
}

// Descriptografa o corpo aes128gcm de um push (um registro só) com as chaves do "navegador".
function decrypt(body, { ecdh, authSecret }) {
    const salt = body.subarray(0, 16);
    const idLength = body.readUInt8(20);
    const serverPublicKey = body.subarray(21, 21 + idLength);
    const ciphertext = body.subarray(21 + idLength);

    const clientPublicKey = ecdh.getPublicKey();
    const sharedSecret = ecdh.computeSecret(serverPublicKey);
    const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), clientPublicKey, serverPublicKey]);
    const ikm = hkdf(sharedSecret, authSecret, keyInfo, 32);
    const contentKey = hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
    const nonce = hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12);

    const decipher = crypto.createDecipheriv("aes-128-gcm", contentKey, nonce);
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
    const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);

    // Fim do registro: delimitador 0x02 seguido de zeros de preenchimento.
    let end = padded.length - 1;
    while (end >= 0 && padded[end] === 0) end -= 1;
    return JSON.parse(padded.subarray(0, end).toString("utf8"));
}

export async function startPushServer() {
    const origin = process.env.PUSH_TEST_ORIGIN;
    const { hostname, port } = new URL(origin);
    const devices = new Map();
    // Endpoints que respondem 410 (assinatura cancelada no navegador).
    const goneIds = new Set();

    const server = http.createServer((request, response) => {
        const chunks = [];
        request.on("data", (chunk) => chunks.push(chunk));
        request.on("end", () => {
            const id = request.url.split("/").pop();
            const device = devices.get(id);
            if (!device || goneIds.has(id)) {
                response.writeHead(410).end();
                return;
            }
            device.messages.push({ headers: request.headers, payload: decrypt(Buffer.concat(chunks), device) });
            response.writeHead(201).end();
        });
    });
    await new Promise((resolve) => server.listen(Number(port), hostname, resolve));

    function createDevice() {
        const id = crypto.randomUUID();
        const ecdh = crypto.createECDH("prime256v1");
        ecdh.generateKeys();
        const authSecret = crypto.randomBytes(16);
        const device = {
            id,
            ecdh,
            authSecret,
            messages: [],
            subscription: {
                endpoint: `${origin}/push/${id}`,
                keys: { p256dh: ecdh.getPublicKey("base64url"), auth: authSecret.toString("base64url") },
            },
        };
        devices.set(id, device);
        return device;
    }

    // Espera o aparelho receber `count` mensagens (o push sai depois da resposta da API).
    async function waitFor(device, count, { timeout = 10_000 } = {}) {
        const deadline = Date.now() + timeout;
        while (device.messages.length < count && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return device.messages;
    }

    // Dá tempo para um push que não deveria sair (e confere que não saiu).
    const settle = (ms = 1_500) => new Promise((resolve) => setTimeout(resolve, ms));

    return {
        createDevice,
        waitFor,
        settle,
        markGone: (device) => goneIds.add(device.id),
        close: () => new Promise((resolve) => server.close(resolve)),
    };
}
