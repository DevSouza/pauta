import { markdownToPdfDefinition } from "lib/markdownPdf";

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
            expect.objectContaining({ text: "código", background: expect.any(String) }),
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
});
