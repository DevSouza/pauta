import { buildCommentTree } from "components/discussions/commentTree";
import { formatPeriod } from "lib/dates";

// Exportação da discussão para Markdown (arquivo .md). Módulo puro, testado em tests/unit/discussionExport.test.js.
// O PDF converte este mesmo Markdown (lib/markdownPdf.js).

const STATUS_NAMES = { open: "Aberta", closed: "Fechada", draft: "Rascunho" };

const dateTime = (value) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const person = (user) => (user ? `${user.name} (@${user.username})` : "alguém");
const quote = (text) =>
    text
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");

function commentLines(node, depth) {
    const { comment, children } = node;
    const lines = [];
    if (comment.deleted) {
        lines.push("_Comentário excluído._");
    } else {
        lines.push(
            `**${person(comment.author)}** · ${dateTime(comment.created_at)}${comment.edited ? " · editado" : ""}`,
            "",
            comment.content_md.trim(),
        );
    }
    const block = lines.join("\n");
    const parts = [depth === 0 ? block : quote(block)];
    // Respostas ficam dentro do comentário respondido, cada nível com mais um ">".
    for (const child of children) parts.push(quote(commentLines(child, depth + 1)));
    return parts.join("\n\n");
}

// Markdown da discussão: título, metadados, descrição e comentários (respostas aninhadas em citações).
export function discussionToMarkdown(discussion, comments = []) {
    const meta = [`**Status:** ${STATUS_NAMES[discussion.status] ?? discussion.status}`, `**Autor:** ${person(discussion.author)}`];
    meta.push(`**Criada em:** ${dateTime(discussion.created_at)}`);
    if (discussion.revisions_count)
        meta.push(`**Versão:** ${discussion.revisions_count}${discussion.edited_at ? ` (editada em ${dateTime(discussion.edited_at)})` : ""}`);
    if (discussion.assignees?.length) meta.push(`**Atribuídos:** ${discussion.assignees.map(person).join(", ")}`);
    if (discussion.tags?.length) meta.push(`**Tags:** ${discussion.tags.map((tag) => tag.name).join(", ")}`);
    const period = formatPeriod(discussion.start_date, discussion.end_date);
    if (period) meta.push(`**Período:** ${period}`);

    const sections = [`# ${discussion.title} (#${discussion.number})`, meta.map((line) => `- ${line}`).join("\n")];
    sections.push(discussion.content_md?.trim() || "_Sem descrição._");

    const tree = buildCommentTree(comments, discussion.id);
    if (tree.length > 0) {
        sections.push("## Comentários");
        for (const node of tree) sections.push(commentLines(node, 0));
    }
    return `${sections.join("\n\n")}\n`;
}

// Nome do arquivo: "123-titulo-da-discussao.md" (ou .pdf) (sem acentos nem símbolos).
export function exportFileName(discussion, extension = "md") {
    const slug = discussion.title
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
        .replace(/-+$/g, "");
    return `${discussion.number}${slug ? `-${slug}` : ""}.${extension}`;
}

export function downloadMarkdown(discussion, comments) {
    const blob = new Blob([discussionToMarkdown(discussion, comments)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = exportFileName(discussion);
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
