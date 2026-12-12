"use client";

import { useId, useState } from "react";

// Discussão de exemplo do hero: mostra o editor (Escrever/Visualizar com Mermaid) e a regra "discussão fechada é
// somente leitura" (RF-DISC-05/06). Conteúdo fictício, marcado como "exemplo".

const MARKDOWN_SOURCE = [
    { kind: "h", text: "## Contexto" },
    { text: "Os pedidos de reembolso chegam pelo chat e" },
    { text: "ninguém sabe em que etapa cada um está." },
    { text: "" },
    { kind: "h", text: "## Proposta" },
    { kind: "f", text: "```mermaid" },
    { text: "flowchart LR" },
    { text: "  A[Pedido] --> B{Gestor aprova?}" },
    { text: "  B -- sim --> C[Financeiro paga]" },
    { text: "  B -- não --> D[Devolvido]" },
    { kind: "f", text: "```" },
];

const COMMENTS = [
    { initials: "AN", name: "Ana", role: "Comentarista", text: "Acima de R$ 500 precisa de uma segunda aprovação?" },
    { initials: "MA", name: "Marina", role: "Atribuída", text: "Sim. A diretoria aprova acima desse valor. Vou atualizar o diagrama." },
];

const TABS = [
    { id: "write", label: "Escrever" },
    { id: "preview", label: "Visualizar" },
];

export default function DiscussionDemo() {
    const [tab, setTab] = useState("preview");
    const [closed, setClosed] = useState(false);
    const baseId = useId();

    function onTabKeyDown(event) {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = tab === "write" ? "preview" : "write";
        setTab(next);
        document.getElementById(`${baseId}-tab-${next}`)?.focus();
    }

    return (
        <article
            aria-label="Exemplo de discussão no Pauta"
            className="min-w-0 overflow-hidden rounded-[18px] border border-border bg-surface shadow-xl shadow-black/10 dark:shadow-black/60"
        >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2 px-5 py-3.5 font-mono text-xs text-muted">
                <span>Financeiro / Discussões / #42</span>
                <span className="rounded-full border border-dashed border-border-strong px-2">exemplo</span>
            </div>

            <div className="flex flex-col gap-2.5 px-5 pt-5">
                <h3 className="text-xl leading-tight">Fluxo de aprovação de reembolsos</h3>
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[13px] text-muted">
                    <StatusPill closed={closed} />
                    <span>
                        por <strong className="font-semibold text-fg-soft">Bruno</strong>
                    </span>
                    <span>
                        Atribuídos: <strong className="font-semibold text-fg-soft">Marina e Caio</strong>
                    </span>
                </div>
            </div>

            <div role="tablist" aria-label="Modo do editor" className="mt-4 flex gap-1 border-b border-border px-5">
                {TABS.map((t) => {
                    const selected = tab === t.id;
                    return (
                        <button
                            key={t.id}
                            id={`${baseId}-tab-${t.id}`}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={`${baseId}-panel-${t.id}`}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => setTab(t.id)}
                            onKeyDown={onTabKeyDown}
                            className={`-mb-px cursor-pointer rounded-t-md border-b-2 px-3 pt-2 pb-2.5 text-[13px] font-semibold transition ${
                                selected ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
                            }`}
                        >
                            {t.label}
                        </button>
                    );
                })}
            </div>

            <div
                role="tabpanel"
                id={`${baseId}-panel-preview`}
                aria-labelledby={`${baseId}-tab-preview`}
                hidden={tab !== "preview"}
                className="px-5 pt-4.5 pb-5"
            >
                <div className="flex flex-col gap-2.5 text-[15px] text-fg-soft">
                    <h4 className="mt-1 font-display text-[15px] font-semibold text-fg">Contexto</h4>
                    <p>Os pedidos de reembolso chegam pelo chat e ninguém sabe em que etapa cada um está.</p>
                    <h4 className="mt-1 font-display text-[15px] font-semibold text-fg">Proposta</h4>
                    <FlowDiagram />
                </div>
            </div>

            <div
                role="tabpanel"
                id={`${baseId}-panel-write`}
                aria-labelledby={`${baseId}-tab-write`}
                hidden={tab !== "write"}
                className="px-5 pt-4.5 pb-5"
            >
                <pre className="overflow-x-auto rounded-xl border border-border bg-surface-2 px-4 py-3.5 font-mono text-[13px] leading-relaxed text-fg-soft">
                    {MARKDOWN_SOURCE.map((line, i) => (
                        <span key={i} className={line.kind === "h" ? "font-medium text-accent" : line.kind === "f" ? "text-muted" : undefined}>
                            {line.text}
                            {"\n"}
                        </span>
                    ))}
                </pre>
            </div>

            <div className="flex flex-col gap-3.5 border-t border-border px-5 pt-4 pb-5">
                <span className="eyebrow">{COMMENTS.length} comentários</span>
                {COMMENTS.map((c) => (
                    <div key={c.name} className="grid grid-cols-[30px_minmax(0,1fr)] gap-2.5">
                        <span
                            aria-hidden="true"
                            className="grid size-7.5 place-items-center rounded-full bg-accent/14 text-xs font-semibold text-accent"
                        >
                            {c.initials}
                        </span>
                        <div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                                <strong className="text-fg">{c.name}</strong>
                                <span className="rounded-full border border-border bg-surface-2 px-1.5 text-[11px] font-semibold text-muted">
                                    {c.role}
                                </span>
                            </div>
                            <p className="mt-0.5 text-sm text-fg-soft">{c.text}</p>
                        </div>
                    </div>
                ))}

                {closed ? (
                    <p className="rounded-[10px] border border-dashed border-border-strong px-3 py-2.5 text-[13px] text-muted">
                        Discussão fechada: ela fica somente leitura. Reabra para comentar ou editar.
                    </p>
                ) : (
                    <div className="flex items-center justify-between gap-2.5 rounded-[10px] border border-border bg-bg py-2 pr-2 pl-3 text-[13px] text-muted">
                        <span className="truncate">Escreva um comentário em Markdown…</span>
                        <span aria-hidden="true" className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-[13px] font-semibold text-white">
                            Comentar
                        </span>
                    </div>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-2 px-5 py-3 text-xs text-muted">
                <span>{closed ? "Fechada por Marina, uma das atribuídas." : "Autor, atribuídos e Administrador podem fechar."}</span>
                <button
                    type="button"
                    onClick={() => setClosed((v) => !v)}
                    className="cursor-pointer rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-[13px] font-semibold text-fg transition hover:bg-bg"
                >
                    {closed ? "Reabrir discussão" : "Fechar discussão"}
                </button>
            </div>
        </article>
    );
}

function StatusPill({ closed }) {
    const tone = closed
        ? "border-muted/30 bg-muted/12 text-muted"
        : "border-emerald-600/30 bg-emerald-600/12 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/12 dark:text-emerald-400";
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-2 text-xs font-semibold ${tone}`}>
            <span aria-hidden="true" className="size-1.75 rounded-full bg-current" />
            {closed ? "Fechada" : "Aberta"}
        </span>
    );
}

// Como o Mermaid desenharia o bloco acima. No app de verdade, a visualização vai renderizar o Mermaid em si.
// Id fixo: o componente aparece uma vez por página, e o id do useId (com caracteres especiais) não é seguro dentro
// de `url(#...)`.
const markerId = "pauta-flow-arrow";

function FlowDiagram() {
    return (
        <div className="mt-1 overflow-x-auto rounded-xl border border-border bg-bg p-3.5">
            <svg
                viewBox="0 0 540 172"
                role="img"
                aria-label="Fluxograma: Pedido leva a Gestor aprova? Se sim, Financeiro paga. Se não, Devolvido."
                className="block h-auto w-full min-w-[300px] font-sans text-[13px]"
            >
                <defs>
                    <marker id={markerId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path className="fill-muted" d="M0 0 10 5 0 10z" />
                    </marker>
                </defs>
                <g className="fill-surface stroke-border-strong" strokeWidth="1.25">
                    <rect x="4" y="66" width="100" height="40" rx="8" />
                    <rect x="390" y="14" width="146" height="40" rx="8" />
                    <rect x="390" y="118" width="146" height="40" rx="8" />
                </g>
                <polygon className="fill-accent/12 stroke-accent" strokeWidth="1.25" points="146,86 222,40 298,86 222,132" />
                <g className="fill-none stroke-muted" strokeWidth="1.5">
                    <path d="M104 86H142" markerEnd={`url(#${markerId})`} />
                    <path d="M298 86C340 86 342 34 386 34" markerEnd={`url(#${markerId})`} />
                    <path d="M298 86C340 86 342 138 386 138" markerEnd={`url(#${markerId})`} />
                </g>
                <g className="fill-fg" textAnchor="middle">
                    <text x="54" y="90.5">
                        Pedido
                    </text>
                    <text x="222" y="90.5">
                        Gestor aprova?
                    </text>
                    <text x="463" y="38.5">
                        Financeiro paga
                    </text>
                    <text x="463" y="142.5">
                        Devolvido
                    </text>
                </g>
                <g className="fill-muted font-mono text-[11.5px]" textAnchor="middle">
                    <text x="334" y="50">
                        sim
                    </text>
                    <text x="334" y="130">
                        não
                    </text>
                </g>
            </svg>
        </div>
    );
}
