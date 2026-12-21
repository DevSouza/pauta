import { discussionToMarkdown, exportFileName } from "lib/discussionExport";
import { downloadMarkdownPdf } from "lib/markdown-pdf";
import { renderMermaidBlock } from "lib/mermaidImage";

// PDF da discussão: o Markdown de `discussionToMarkdown` convertido pela lib markdown-pdf, com os blocos ```mermaid
// desenhados como imagem.
export function downloadPdf(discussion, comments) {
    return downloadMarkdownPdf(discussionToMarkdown(discussion, comments), {
        title: `${discussion.title} (#${discussion.number})`,
        fileName: exportFileName(discussion, "pdf"),
        renderCode: renderMermaidBlock,
    });
}
