import { fetchPublicJson, isPublicAddress } from "infra/safeFetch.js";

// O servidor busca URLs informadas por terceiros (metadados do cliente OAuth): nada da rede interna.
describe("isPublicAddress", () => {
    test.each([
        "127.0.0.1",
        "10.1.2.3",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::1",
        "::",
        "fe80::1",
        "fd00::1",
        "::ffff:127.0.0.1",
        "64:ff9b::7f00:1",
        "2002:7f00:1::",
        "nada",
    ])("recusa %s", (address) => expect(isPublicAddress(address)).toBe(false));

    test.each(["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"])("aceita %s", (address) => expect(isPublicAddress(address)).toBe(true));

    test.each(["http://exemplo.com/c.json", "https://127.0.0.1/c.json", "https://[::1]/c.json", "https://localhost/c.json"])(
        "fetchPublicJson recusa %s",
        async (url) => {
            await expect(fetchPublicJson(url)).rejects.toThrow();
        },
    );
});
