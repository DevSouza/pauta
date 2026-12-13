"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { useState } from "react";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import MermaidDiagram from "components/markdown/MermaidDiagram";
import remarkReferences, { MENTION_PREFIX } from "components/markdown/remarkReferences";
import { TaskCheckbox, TaskControlContext, TaskItem } from "components/markdown/taskList";
import FormError from "components/ui/FormError";
import StatusLabel from "components/ui/StatusLabel";
import { useReferences } from "hooks/groups/useReferences";
import useUser from "hooks/useUser";
import { extractReferenceNumbers, neutralizeEscapes } from "lib/markdownText";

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
    li: TaskItem,
    input: TaskCheckbox,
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

// Links criados pelo remarkReferences: referência a discussão (status, título e número) e menção a membro.
function referenceAnchor(discussionsByHref, membersByUsername, viewerUsername) {
    return function Anchor({ node, href, children, ...props }) {
        const referenced = discussionsByHref.get(href);
        if (referenced) {
            return (
                <Link
                    href={href}
                    className="not-prose mx-0.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 align-middle text-[13px] font-medium text-fg no-underline hover:border-accent"
                >
                    <StatusLabel status={referenced.status} size="small" />
                    <span className="min-w-0 truncate">{referenced.title}</span>
                    <span className="text-muted">#{referenced.number}</span>
                </Link>
            );
        }
        if (href?.startsWith(MENTION_PREFIX)) {
            const member = membersByUsername.get(href.slice(MENTION_PREFIX.length));
            return (
                // data-me: a menção a quem está lendo, alvo da rolagem vinda de uma notificação.
                <span
                    data-me={member && member.username === viewerUsername ? "" : undefined}
                    className="rounded bg-accent/12 px-1 font-semibold text-accent"
                    title={member?.name}
                >
                    {children}
                </span>
            );
        }
        return components.a({ node, href, children, ...props });
    };
}

/**
 *   <MarkdownView content={discussion.content_md} />
 *
 * `references` (números) e `mentions` (usernames) limitam o que vira link/destaque: é o que valia quando o texto foi
 * salvo. Sem elas (pré-visualização), tudo o que existe agora é marcado. "\\#12" e "\\@nome" nunca são marcados.
 *
 * Com `onToggleTask(line, checked)`, as caixinhas de "- [ ]" ficam clicáveis; a função salva o texto (pode lançar).
 *
 * `emptyText` aparece quando o conteúdo está vazio (útil na aba Visualizar do editor).
 */
export default function MarkdownView({ content, className = "", emptyText, references, mentions, onToggleTask }) {
    const [pending, setPending] = useState(null);
    const [taskError, setTaskError] = useState(null);

    async function toggle(line, checked) {
        setPending({ line, checked });
        setTaskError(null);
        try {
            await onToggleTask(line, checked);
        } catch (error) {
            setTaskError(error);
        } finally {
            setPending(null);
        }
    }

    const { user } = useUser({ redirectOnUnauthorized: false });
    const { groupId } = useParams();
    const numbers = extractReferenceNumbers(content ?? "");
    const hasMention = (content ?? "").includes("@");
    const { data } = useReferences(groupId, { numbers: numbers.join(","), enabled: numbers.length > 0 || hasMention });

    if (!content?.trim()) {
        return emptyText ? <p className={`text-[15px] text-muted italic ${className}`}>{emptyText}</p> : null;
    }

    const discussions = (data?.discussions ?? []).filter((item) => !references || references.includes(item.number));
    const discussionsByHref = new Map(discussions.map((item) => [`/grupos/${groupId}/discussoes/${item.id}`, item]));
    const discussionHrefs = new Map([...discussionsByHref].map(([href, item]) => [item.number, href]));
    const allowed = mentions && new Set(mentions.map((username) => username.toLowerCase()));
    const members = (data?.members ?? []).filter((member) => !allowed || allowed.has(member.username.toLowerCase()));
    const membersByUsername = new Map(members.map((member) => [member.username.toLowerCase(), member]));

    return (
        <TaskControlContext.Provider value={onToggleTask ? { toggle, pending } : null}>
            <FormError error={taskError} />
            <div className={`${PROSE_CLASSES} ${className}`} style={PROSE_VARS}>
                <ReactMarkdown
                    remarkPlugins={[remarkGfm, [remarkReferences, { discussionHrefs, usernames: new Set(membersByUsername.keys()) }]]}
                    rehypePlugins={[[rehypeSanitize, schema]]}
                    components={{ ...components, a: referenceAnchor(discussionsByHref, membersByUsername, user?.username) }}
                >
                    {neutralizeEscapes(content)}
                </ReactMarkdown>
            </div>
        </TaskControlContext.Provider>
    );
}
