import { discussionMetadata, discussionToMarkdown, exportFileName } from "lib/discussionExport";
import { downloadMarkdownPdf } from "lib/markdown-pdf";
import { renderMermaidBlock } from "lib/mermaidImage";

// Propriedades do documento PDF (as que o leitor mostra em "Propriedades"): autor, assunto, tags, datas de criação e
// modificação e, como propriedades personalizadas, a versão e as datas em ISO.
export function discussionPdfInfo(discussion) {
    const meta = discussionMetadata(discussion);
    return {
        author: discussion.author?.name,
        subject: `Discussão #${meta.number} (${meta.status})`,
        keywords: discussion.tags?.map((tag) => tag.name).join(", "),
        creationDate: new Date(discussion.created_at),
        modDate: new Date(discussion.edited_at ?? discussion.created_at),
        CriadaEm: meta.createdAt,
        EditadaEm: meta.editedAt,
        Versao: meta.version ? String(meta.version) : null,
    };
}

// PDF da discussão: o Markdown de `discussionToMarkdown` convertido pela lib markdown-pdf, com os blocos ```mermaid
// desenhados como imagem.
export function downloadPdf(discussion, comments) {
    return downloadMarkdownPdf(discussionToMarkdown(discussion, comments, { versionLine: false, createdLine: false }), {
        title: `${discussion.title} (#${discussion.number})`,
        info: discussionPdfInfo(discussion),
        footerText: discussion.revisions_count ? `Versão ${discussion.revisions_count}` : "",
        fileName: exportFileName(discussion, "pdf"),
        renderCode: renderMermaidBlock,
    });
}
