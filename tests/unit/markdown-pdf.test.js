import { markdownToPdfDefinition } from "lib/markdown-pdf/convert";

const text = (value) => ({ type: "text", value });
const para = (...children) => ({ type: "paragraph", children });
const root = (...children) => ({ type: "root", children });
const content = (...children) => markdownToPdfDefinition(root(...children)).content;
const plain = (runs) => (Array.isArray(runs) ? runs.map(plain).join("") : typeof runs === "string" ? runs : (runs.text && plain(runs.text)) || "");

describe("markdownToPdfDefinition", () => {
    test("título e estilos em linha", () => {
        const [title, paragraph] = content(
            { type: "heading", depth: 1, children: [text("Título")] },
            para(
                { type: "strong", children: [text("negrito")] },
                { type: "emphasis", children: [text("itálico")] },
                { type: "delete", children: [text("riscado")] },
                { type: "inlineCode", value: "código" },
            ),
        );
        expect(title).toMatchObject({ fontSize: 22, bold: true });
        expect(plain(title.text)).toBe("Título");
        expect(paragraph.text).toEqual([
            expect.objectContaining({ text: "negrito", bold: true }),
            expect.objectContaining({ text: "itálico", italics: true }),
            expect.objectContaining({ text: "riscado", decoration: "lineThrough" }),
            expect.objectContaining({ text: "\u00A0código\u00A0", background: expect.any(String) }),
        ]);
    });

    test("listas com tarefas e lista numerada a partir do número inicial", () => {
        const item = (checked, value) => ({ type: "listItem", checked, children: [para(text(value))] });
        const [list, ordered] = content(
            { type: "list", ordered: false, children: [item(false, "aberta"), item(true, "feita"), item(null, "comum")] },
            { type: "list", ordered: true, start: 3, children: [item(null, "três")] },
        );
        expect(list.ul.map((entry) => plain(entry.text))).toEqual(["[ ] aberta", "[x] feita", "comum"]);
        expect(ordered).toMatchObject({ start: 3 });
        expect(ordered.ol).toHaveLength(1);
    });

    test("links só http(s) e mailto; outros viram texto", () => {
        const [paragraph] = content(
            para(
                { type: "link", url: "https://exemplo.com", children: [text("ok")] },
                { type: "link", url: "javascript:alert(1)", children: [text("ruim")] },
            ),
        );
        expect(paragraph.text[0]).toMatchObject({ text: "ok", link: "https://exemplo.com" });
        expect(paragraph.text[1].link).toBeUndefined();
    });

    test("código, Mermaid, citação aninhada, tabela e regra", () => {
        const cell = (value) => ({ type: "tableCell", children: [text(value)] });
        const row = (...values) => ({ type: "tableRow", children: values.map(cell) });
        const nodes = content(
            { type: "code", lang: "mermaid", value: "graph TD" },
            { type: "blockquote", children: [para(text("a")), { type: "blockquote", children: [para(text("b"))] }] },
            { type: "table", align: [null, "right"], children: [row("A", "B"), row("1", "2")] },
            { type: "thematicBreak" },
        );
        expect(nodes[0].text).toBe("Diagrama Mermaid (código-fonte)");
        expect(nodes[1]).toMatchObject({ text: "graph TD", preserveLeadingSpaces: true });
        expect(nodes[2].stack[1].stack).toBeDefined();
        expect(nodes[3].table.body).toHaveLength(2);
        expect(nodes[3].table.body[0][0].text).toEqual([expect.objectContaining({ text: "A", bold: true })]);
        expect(nodes[3].table.body[0][1].alignment).toBe("right");
        expect(nodes[4].canvas).toBeDefined();
    });

    test("html cru é ignorado", () => {
        expect(content({ type: "html", value: "<script>x</script>" })).toEqual([]);
    });

    test("bloco com figura vira imagem; sem figura continua como código", () => {
        const withPicture = { type: "code", lang: "mermaid", value: "graph TD" };
        const without = { type: "code", lang: "mermaid", value: "graph LR" };
        const images = new Map([[withPicture, { image: "data:image/png;base64,AAAA", width: 200, height: 100 }]]);
        const { content } = markdownToPdfDefinition(root(withPicture, without), { images });
        expect(content[0]).toMatchObject({ image: "data:image/png;base64,AAAA", width: 200, height: 100, alignment: "center" });
        expect(content[1].text).toBe("Diagrama Mermaid (código-fonte)");
    });

    test("a figura também vale dentro de citação e de lista", () => {
        const inQuote = { type: "code", lang: "mermaid", value: "a" };
        const inList = { type: "code", lang: "mermaid", value: "b" };
        const images = new Map([
            [inQuote, { image: "q", width: 1, height: 1 }],
            [inList, { image: "l", width: 1, height: 1 }],
        ]);
        const { content } = markdownToPdfDefinition(
            root(
                { type: "blockquote", children: [inQuote] },
                { type: "list", ordered: false, children: [{ type: "listItem", checked: null, children: [inList] }] },
            ),
            { images },
        );
        expect(content[0].stack[0].image).toBe("q");
        expect(content[1].ul[0].image).toBe("l");
    });

    test("rodapé: texto à esquerda e página à direita", () => {
        const { footer } = markdownToPdfDefinition(root(), { footerText: "Versão 3" });
        const [left, right] = footer(2, 5).columns;
        expect(left).toMatchObject({ text: "Versão 3", alignment: "left" });
        expect(right).toMatchObject({ text: "2 / 5", alignment: "right" });
    });

    test("info do documento vem junto do título", () => {
        const { info } = markdownToPdfDefinition(root(), { title: "T", info: { author: "Ana", Versao: "3" } });
        expect(info).toEqual({ title: "T", author: "Ana", Versao: "3" });
    });
});
