import { safeNext, safeNextOrNull, withNext } from "lib/safeNext.js";

describe("lib/safeNext (redirecionamento seguro)", () => {
    test("aceita caminhos internos", () => {
        expect(safeNext("/grupos/abc?aba=membros")).toBe("/grupos/abc?aba=membros");
        expect(safeNext("/convites/token-123")).toBe("/convites/token-123");
    });

    test("recusa destinos externos ou malformados", () => {
        for (const value of [
            "//malicioso.example",
            "/\\malicioso.example",
            "https://malicioso.example",
            "javascript:alert(1)",
            "grupos",
            "",
            "/a\nb",
            null,
            undefined,
            42,
        ]) {
            expect(safeNext(value)).toBe("/grupos");
            expect(safeNextOrNull(value)).toBeNull();
        }
    });

    test("withNext só acrescenta um destino válido", () => {
        expect(withNext("/entrar", "/convites/x")).toBe("/entrar?next=%2Fconvites%2Fx");
        expect(withNext("/entrar?aviso=a", "/grupos")).toBe("/entrar?aviso=a&next=%2Fgrupos");
        expect(withNext("/entrar", "//malicioso.example")).toBe("/entrar");
    });
});
