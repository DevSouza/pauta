import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { discussionToMarkdown, exportFileName } from "lib/discussionExport";
import { markdownToPdfDefinition } from "lib/markdownPdf";

const parser = unified().use(remarkParse).use(remarkGfm);

// Definição do PDF da discussão: o Markdown de `discussionToMarkdown` interpretado e convertido em documento.
export function discussionPdfDefinition(discussion, comments) {
    const tree = parser.parse(discussionToMarkdown(discussion, comments));
    return markdownToPdfDefinition(tree, { title: `${discussion.title} (#${discussion.number})` });
}

// Gera e baixa o PDF. O pdfmake e as fontes (~1 MB) só são carregados aqui, quando alguém exporta.
export async function downloadPdf(discussion, comments) {
    const [{ default: pdfMake }, vfsModule] = await Promise.all([import("pdfmake/build/pdfmake.min.js"), import("pdfmake/build/vfs_fonts.js")]);
    pdfMake.addVirtualFileSystem(vfsModule.default ?? vfsModule);
    await pdfMake.createPdf(discussionPdfDefinition(discussion, comments)).download(exportFileName(discussion, "pdf"));
}
