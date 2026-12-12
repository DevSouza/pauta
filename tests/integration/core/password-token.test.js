import password from "models/password.js";
import token from "models/token.js";

describe("models/password", () => {
    test("gera hash Argon2id e confere a senha", async () => {
        const hash = await password.hash("minha-senha-forte");
        expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
        expect(await password.compare("minha-senha-forte", hash)).toBe(true);
        expect(await password.compare("senha-errada", hash)).toBe(false);
    });

    test("hashes diferentes para a mesma senha (salt)", async () => {
        expect(await password.hash("igual")).not.toBe(await password.hash("igual"));
    });

    test("compare devolve false para hash ausente ou inválido", async () => {
        expect(await password.compare("qualquer", null)).toBe(false);
        expect(await password.compare("qualquer", "nao-e-um-hash")).toBe(false);
    });
});

describe("models/token", () => {
    test("gera tokens base64url de 43 caracteres e únicos", () => {
        const first = token.generate();
        expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(token.generate()).not.toBe(first);
    });

    test("hash é SHA-256 hexadecimal e determinístico", () => {
        expect(token.hash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        expect(token.hash("abc")).toHaveLength(64);
    });
});
