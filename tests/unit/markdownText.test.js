import {
    extractMentionNames,
    extractReferenceNumbers,
    findTrigger,
    MENTION_REGEX,
    neutralizeEscapes,
    replaceOutsideCode,
    toggleTask,
    countTasks,
} from "lib/markdownText";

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

describe("barra invertida: escrever sem marcar", () => {
    test("\\@nome e \\#12 não contam", () => {
        const text = "\\#1 e \\@ana, mas #2 e @bia";
        expect(extractReferenceNumbers(text)).toEqual([2]);
        expect([...extractMentionNames(text)]).toEqual(["bia"]);
    });

    test("na exibição a barra vira um caractere invisível, sem tocar em código nem em outros escapes", () => {
        expect(neutralizeEscapes("\\#1 \\@ana")).toBe("#\u20601 @\u2060ana");
        expect(neutralizeEscapes("`\\#1` e \\# título")).toBe("`\\#1` e \\# título");
    });
});

describe("toggleTask", () => {
    const text = "Lista:\n- [ ] um\n  * [x] dois\n> 1. [ ] três\n- sem caixa";

    test("marca e desmarca só a linha pedida", () => {
        expect(toggleTask(text, 2, true).split("\n")).toEqual(["Lista:", "- [x] um", "  * [x] dois", "> 1. [ ] três", "- sem caixa"]);
        expect(toggleTask(text, 3, false).split("\n")[2]).toBe("  * [ ] dois");
        expect(toggleTask(text, 4, true).split("\n")[3]).toBe("> 1. [x] três");
    });

    test("linha que não é tarefa devolve null", () => {
        expect(toggleTask(text, 1, true)).toBeNull();
        expect(toggleTask(text, 5, true)).toBeNull();
        expect(toggleTask(text, 99, true)).toBeNull();
    });
});

describe("contagem de tarefas", () => {
    test("conta caixinhas abertas e marcadas em qualquer tipo de lista", () => {
        const text = "- [ ] a\n- [x] b\n* [X] c\n1. [ ] d\n  + [ ] sub\n> - [x] citada";
        expect(countTasks(text)).toEqual({ total: 6, done: 3 });
    });

    test("ignora blocos de código, texto comum e caixinha sem espaço depois", () => {
        const text = "```\n- [ ] no código\n```\n~~~md\n- [x] também\n~~~\n[ ] solto\n- [ ]sem espaço\n- [] errada\n- [ ] vale";
        expect(countTasks(text)).toEqual({ total: 1, done: 0 });
    });

    test("texto sem tarefas", () => {
        expect(countTasks("")).toEqual({ total: 0, done: 0 });
        expect(countTasks("- item\n1. outro")).toEqual({ total: 0, done: 0 });
    });
});
