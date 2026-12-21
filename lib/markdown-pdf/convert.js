// Converte a árvore do Markdown (mdast, com GFM) no documento do pdfmake: o texto é desenhado como documento, sem
// depender da tela. Módulo puro, testado em tests/unit/markdownPdf.test.js; quem interpreta o Markdown e gera o
// arquivo é lib/markdown-pdf/index.js.

// Cor do código em linha: lib/markdown-pdf/inlineCode.js reconhece o fundo por ela para arredondar os cantos.
export const INLINE_CODE_BACKGROUND = "#e6e9ed";

const COLORS = { text: "#1f2328", muted: "#59636e", link: "#0969da", inlineCode: INLINE_CODE_BACKGROUND, codeBlock: "#f6f8fa", rule: "#d1d9e0" };
const HEADING_SIZES = [22, 18, 15, 13, 12, 11];

function safeLink(url) {
    return /^(https?:|mailto:)/i.test(url ?? "") ? url : null;
}

// Trechos de texto de uma linha: negrito, itálico, riscado, código e link herdam o estilo de quem os contém.
function inlines(nodes = [], style = {}) {
    return nodes.flatMap((node) => {
        switch (node.type) {
            case "text":
                return [{ text: node.value, ...style }];
            case "strong":
                return inlines(node.children, { ...style, bold: true });
            case "emphasis":
                return inlines(node.children, { ...style, italics: true });
            case "delete":
                return inlines(node.children, { ...style, decoration: "lineThrough" });
            case "inlineCode":
                // Espaços fixos nas pontas dão o respiro (padding) dentro do fundo sem encostar nas palavras vizinhas.
                return [{ text: `\u00A0${node.value}\u00A0`, ...style, background: COLORS.inlineCode }];
            case "break":
                return [{ text: "\n" }];
            case "link": {
                const link = safeLink(node.url);
                return inlines(node.children, link ? { ...style, link, color: COLORS.link, decoration: "underline" } : style);
            }
            case "image": {
                const link = safeLink(node.url);
                const label = node.alt || node.url;
                return [{ text: `[imagem: ${label}]`, ...style, ...(link ? { link, color: COLORS.link } : { italics: true }) }];
            }
            case "html":
                return [];
            default:
                return node.children ? inlines(node.children, style) : node.value ? [{ text: node.value, ...style }] : [];
        }
    });
}

function listItem(item, ordered, options) {
    const content = blocks(item.children, { ...options, tight: true });
    if (typeof item.checked === "boolean" && !ordered) {
        const mark = { text: item.checked ? "[x] " : "[ ] ", color: COLORS.muted };
        const first = content[0];
        if (first && Array.isArray(first.text)) first.text = [mark, ...first.text];
        else content.unshift({ text: [mark] });
    }
    return content.length === 1 ? content[0] : { stack: content };
}

function table(node) {
    const columns = Math.max(...node.children.map((row) => row.children.length), 1);
    const body = node.children.map((row, rowIndex) =>
        Array.from({ length: columns }, (_, column) => {
            const cell = row.children[column];
            return {
                text: cell ? inlines(cell.children, rowIndex === 0 ? { bold: true } : {}) : "",
                alignment: node.align?.[column] ?? "left",
                margin: [2, 2, 2, 2],
            };
        }),
    );
    return {
        table: { headerRows: 1, widths: Array(columns).fill("*"), body },
        layout: { hLineColor: COLORS.rule, vLineColor: COLORS.rule, hLineWidth: () => 0.5, vLineWidth: () => 0.5 },
        margin: [0, 2, 0, 8],
    };
}

function block(node, options) {
    const { tight, images } = options;
    const bottom = tight ? 2 : 6;
    switch (node.type) {
        case "heading":
            return [
                {
                    text: inlines(node.children),
                    fontSize: HEADING_SIZES[node.depth - 1] ?? 11,
                    bold: true,
                    margin: [0, node.depth === 1 ? 0 : 10, 0, 5],
                    ...(node.depth <= 2 ? { headlineLevel: node.depth } : {}),
                },
            ];
        case "paragraph":
            return [{ text: inlines(node.children), margin: [0, 0, 0, bottom] }];
        case "list": {
            const items = node.children.map((item) => listItem(item, node.ordered, options));
            return [node.ordered ? { ol: items, start: node.start ?? 1, margin: [0, 0, 0, bottom] } : { ul: items, margin: [0, 0, 0, bottom] }];
        }
        case "code": {
            // Bloco que o app soube desenhar (ex.: Mermaid): entra como imagem, centralizada e sem passar da página.
            const picture = images?.get(node);
            if (picture) return [{ image: picture.image, width: picture.width, height: picture.height, alignment: "center", margin: [0, 2, 0, 10] }];
            const caption =
                node.lang === "mermaid" ? [{ text: "Diagrama Mermaid (código-fonte)", fontSize: 8, color: COLORS.muted, margin: [0, 0, 0, 2] }] : [];
            return [...caption, { text: node.value, preserveLeadingSpaces: true, fontSize: 9, background: COLORS.codeBlock, margin: [0, 0, 0, 8] }];
        }
        case "blockquote":
            return [{ stack: blocks(node.children, options), margin: [10, 0, 0, 4], color: COLORS.muted }];
        case "table":
            return [table(node)];
        case "thematicBreak":
            return [{ canvas: [{ type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: COLORS.rule }], margin: [0, 6, 0, 8] }];
        case "html":
        case "definition":
        case "yaml":
            return [];
        default:
            return node.children ? blocks(node.children, options) : [];
    }
}

function blocks(nodes = [], options = {}) {
    return nodes.flatMap((node) => block(node, options));
}

// Documento do pdfmake a partir da árvore (raiz "root" do mdast).
// `images`: Map de nó `code` → { image (data URL), width, height } com os blocos que viraram imagem.
// `info`: propriedades do documento (author, subject, keywords, creationDate, modDate e quaisquer outras, que viram
// propriedades personalizadas do PDF).
// `footerText`: texto à esquerda do rodapé de cada página (o número da página fica à direita).
export function markdownToPdfDefinition(tree, { title = "", images, info = {}, footerText = "" } = {}) {
    return {
        info: { title, ...info },
        pageSize: "A4",
        pageMargins: [40, 48, 40, 48],
        defaultStyle: { font: "Roboto", fontSize: 10.5, lineHeight: 1.25, color: COLORS.text },
        content: blocks(tree.children, { images }),
        footer: (current, total) => ({
            columns: [
                { text: footerText, alignment: "left" },
                { text: `${current} / ${total}`, alignment: "right" },
            ],
            fontSize: 8,
            color: COLORS.muted,
            margin: [40, 16, 40, 0],
        }),
    };
}
