"use client";

import ReactMarkdown from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import MermaidDiagram from "components/markdown/MermaidDiagram";

// Renderiza o Markdown salvo pelo usuário (discussões e comentários).
//
// Segurança: o react-markdown não interpreta HTML cru (ele aparece como texto), e o rehype-sanitize ainda passa a
// árvore pelo schema padrão do GitHub — nada de <script>, atributos `on*` ou links `javascript:`. Imagens ficam
// permitidas (http/https), como no GitHub.

const schema = {
    ...defaultSchema,
    attributes: {
        ...defaultSchema.attributes,
        // Mantém só `language-*` em <code>, usado para detectar ```mermaid e para destacar a linguagem.
        code: [["className", /^language-[\w-]+$/]],
    },
};

// Cores da tipografia ligadas aos tokens do tema (claro/escuro), como o `.prose-post` do devsouza.com.br.
const PROSE_VARS = {
    "--tw-prose-body": "var(--fg-soft)",
    "--tw-prose-headings": "var(--fg)",
    "--tw-prose-lead": "var(--fg-soft)",
    "--tw-prose-links": "var(--accent)",
    "--tw-prose-bold": "var(--fg)",
    "--tw-prose-counters": "var(--muted)",
    "--tw-prose-bullets": "var(--muted)",
    "--tw-prose-hr": "var(--border)",
    "--tw-prose-quotes": "var(--fg-soft)",
    "--tw-prose-quote-borders": "var(--border-strong)",
    "--tw-prose-captions": "var(--muted)",
    "--tw-prose-kbd": "var(--fg)",
    "--tw-prose-code": "var(--fg)",
    "--tw-prose-pre-code": "var(--fg)",
    "--tw-prose-pre-bg": "var(--surface-2)",
    "--tw-prose-th-borders": "var(--border-strong)",
    "--tw-prose-td-borders": "var(--border)",
};

const PROSE_CLASSES = [
    "prose max-w-none text-[15px] leading-relaxed break-words",
    "prose-headings:font-display prose-headings:tracking-tight",
    "prose-a:font-medium prose-a:underline-offset-4",
    "prose-code:before:content-none prose-code:after:content-none",
    "prose-code:rounded-md prose-code:border prose-code:border-border prose-code:bg-surface-2 prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal",
    "prose-pre:rounded-xl prose-pre:border prose-pre:border-border prose-pre:text-[13px]",
    "[&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
    "prose-img:rounded-xl prose-img:border prose-img:border-border",
    "prose-blockquote:not-italic prose-blockquote:font-normal",
    "[&_table]:block [&_table]:overflow-x-auto",
    "[&>:first-child]:mt-0 [&>:last-child]:mb-0",
].join(" ");

function isExternal(href) {
    return /^https?:\/\//i.test(href ?? "");
}

const components = {
    // ```mermaid vira diagrama; o resto continua como bloco de código.
    pre({ node, children, ...props }) {
        const code = node?.children?.[0];
        const classNames = code?.properties?.className ?? [];
        if (code?.tagName === "code" && classNames.includes("language-mermaid")) {
            const chart = code.children
                .map((child) => child.value ?? "")
                .join("")
                .trim();
            return <MermaidDiagram chart={chart} />;
        }
        return <pre {...props}>{children}</pre>;
    },
    a({ node, href, children, ...props }) {
        const external = isExternal(href);
        return (
            <a href={href} {...props} {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}>
                {children}
            </a>
        );
    },
};

/**
 *   <MarkdownView content={discussion.content_md} />
 *
 * `emptyText` aparece quando o conteúdo está vazio (útil na aba Visualizar do editor).
 */
export default function MarkdownView({ content, className = "", emptyText }) {
    if (!content?.trim()) {
        return emptyText ? <p className={`text-[15px] text-muted italic ${className}`}>{emptyText}</p> : null;
    }

    return (
        <div className={`${PROSE_CLASSES} ${className}`} style={PROSE_VARS}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeSanitize, schema]]} components={components}>
                {content}
            </ReactMarkdown>
        </div>
    );
}
