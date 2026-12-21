import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { INLINE_CODE_BACKGROUND, markdownToPdfDefinition } from "lib/markdown-pdf/convert";
import { roundInlineCodeBackground } from "lib/markdown-pdf/inlineCode";

// Markdown → PDF no navegador (pdfmake). Interpreta o Markdown (com GFM), converte a árvore em documento e baixa o
// arquivo. O texto sai como texto (selecionável); o que o PDF não sabe desenhar fica por conta do gancho `renderCode`.
//
//   await downloadMarkdownPdf(markdown, { title, info, footerText, fileName, renderCode })
//
// `info` são as propriedades do documento PDF (author, subject, keywords, creationDate, modDate e outras).
//
// `renderCode(node)` é chamado para cada bloco de código (` ``` `), com `node = { lang, value }`, e devolve
// `{ image, width, height }` (imagem em data URL, tamanho em pontos do PDF) para o bloco virar figura, ou `null`
// para ele ficar como código. Se lançar erro, o bloco também fica como código. É assim que o app desenha o Mermaid
// sem a lib saber o que é Mermaid.

const parser = unified().use(remarkParse).use(remarkGfm);

function codeNodes(node, found = []) {
    if (node.type === "code") found.push(node);
    node.children?.forEach((child) => codeNodes(child, found));
    return found;
}

// Árvore do Markdown e o `images` (nó `code` → figura) que o conversor usa.
export async function parseMarkdownForPdf(markdown, { renderCode } = {}) {
    const tree = parser.parse(markdown ?? "");
    const images = new Map();
    if (renderCode) {
        for (const node of codeNodes(tree)) {
            try {
                const picture = await renderCode(node);
                if (picture) images.set(node, picture);
            } catch {
                // Bloco que não desenhou continua como código no PDF.
            }
        }
    }
    return { tree, images };
}

// Gera e baixa o PDF. O pdfmake e as fontes (~1 MB) só são carregados aqui, quando alguém exporta.
export async function downloadMarkdownPdf(markdown, { title = "", info, footerText, fileName = "documento.pdf", renderCode } = {}) {
    const [{ tree, images }, { default: pdfMake }, vfsModule] = await Promise.all([
        parseMarkdownForPdf(markdown, { renderCode }),
        import("pdfmake/build/pdfmake.min.js"),
        import("pdfmake/build/vfs_fonts.js"),
    ]);
    pdfMake.addVirtualFileSystem(vfsModule.default ?? vfsModule);
    await roundInlineCodeBackground(pdfMake, INLINE_CODE_BACKGROUND);
    await pdfMake.createPdf(markdownToPdfDefinition(tree, { title, images, info, footerText })).download(fileName);
}
