import { lookup } from "node:dns";
import https from "node:https";
import { BlockList, isIP } from "node:net";

// GET de um JSON numa URL informada por terceiros (documento de metadados de um cliente OAuth), sem virar porta de
// entrada para a rede interna (SSRF): só https, só endereços públicos, sem seguir redirecionamento, com limite de
// tempo e de tamanho. O endereço é conferido no mesmo lookup usado pela conexão (não dá para trocar o DNS no meio).

const blocked = new BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8],
    ["10.0.0.0", 8],
    ["100.64.0.0", 10],
    ["127.0.0.0", 8],
    ["169.254.0.0", 16],
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.88.99.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4],
    ["240.0.0.0", 4],
]) {
    blocked.addSubnet(network, prefix, "ipv4");
}

// Em IPv6 vale o contrário: só o espaço global (2000::/3), menos os túneis que embutem um IPv4 qualquer.
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 32, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address) {
    const family = isIP(address);
    if (family === 4) return !blocked.check(address, "ipv4");
    if (family === 6) return globalIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
    return false;
}

function publicLookup(hostname, options, callback) {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) return callback(error);
        if (addresses.length === 0 || !addresses.every((item) => isPublicAddress(item.address))) {
            return callback(new Error(`Endereço não permitido para ${hostname}`));
        }
        if (options.all) return callback(null, addresses);
        return callback(null, addresses[0].address, addresses[0].family);
    });
}

export function fetchPublicJson(url, { timeoutMs = 5000, maxBytes = 32 * 1024 } = {}) {
    const target = new URL(url);
    // IP literal não passa pelo lookup: recusa direto (um documento de metadados sempre tem domínio).
    if (target.protocol !== "https:" || isIP(target.hostname.replace(/^\[|\]$/g, ""))) {
        return Promise.reject(new Error("URL não permitida"));
    }

    return new Promise((resolve, reject) => {
        const request = https.get(
            target,
            { lookup: publicLookup, signal: AbortSignal.timeout(timeoutMs), headers: { Accept: "application/json" } },
            (response) => {
                if (response.statusCode !== 200) {
                    response.destroy();
                    return reject(new Error(`Resposta ${response.statusCode}`));
                }
                const chunks = [];
                let size = 0;
                response.on("data", (chunk) => {
                    size += chunk.length;
                    if (size > maxBytes) return response.destroy(new Error("Documento grande demais"));
                    chunks.push(chunk);
                });
                response.on("error", reject);
                response.on("end", () => {
                    try {
                        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
                    } catch (error) {
                        reject(error);
                    }
                });
            },
        );
        request.on("error", reject);
    });
}
