import { extractReferenceNumbers, findTrigger, MENTION_REGEX, replaceOutsideCode } from "lib/markdownText";

const mentions = (text) => [...text.matchAll(MENTION_REGEX)].map((match) => match[1]);

describe("referências e menções no texto", () => {
    test("acha #N fora de palavras, URLs e código", () => {
        const text = "Ver #2 e (#10). Não: a#3, /pagina#4, ##5, `#6`\n```\n#7\n```\n#2 de novo";
        expect(extractReferenceNumbers(text)).toEqual([2, 10]);
    });

    test("@nome não casa com e-mail", () => {
        expect(mentions("oi @maria_1, fale com joao@exemplo.com e (@ana).")).toEqual(["maria_1", "ana"]);
    });

    test("não substitui dentro de código, inclusive bloco sem fechar", () => {
        const upper = (text) => text.toUpperCase();
        expect(replaceOutsideCode("a `b` c", upper)).toBe("A `b` C");
        expect(replaceOutsideCode("x\n~~~\ny\n~~~\nz", upper)).toBe("X\n~~~\ny\n~~~\nZ");
        expect(replaceOutsideCode("x\n```\ny", upper)).toBe("X\n```\ny");
    });
});

describe("findTrigger (auto-complete)", () => {
    test("@ e # antes do cursor", () => {
        expect(findTrigger("oi @ma", 6)).toEqual({ char: "@", query: "ma", start: 3, end: 6 });
        expect(findTrigger("ver #1", 6)).toEqual({ char: "#", query: "1", start: 4, end: 6 });
        expect(findTrigger("@", 1)).toMatchObject({ char: "@", query: "" });
    });

    test("não abre em e-mail, em título Markdown nem depois de espaço", () => {
        expect(findTrigger("joao@ex", 7)).toBeNull();
        expect(findTrigger("#", 1)).toBeNull();
        expect(findTrigger("texto\n#", 7)).toBeNull();
        expect(findTrigger("@ana ", 5)).toBeNull();
    });
});
