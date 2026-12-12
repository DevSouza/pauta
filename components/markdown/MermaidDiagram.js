"use client";

import { useEffect, useId, useState } from "react";
import { useColorMode } from "hooks/useColorMode";

// Desenha um bloco ```mermaid no navegador. A biblioteca é pesada (~1 MB), então só é baixada quando a página tem
// um diagrama (import dinâmico). `securityLevel: "strict"` impede scripts e links `javascript:` no SVG gerado
// (o Mermaid passa o resultado pelo DOMPurify). Erro de sintaxe vira uma mensagem com o código, sem quebrar a página.

let mermaidPromise;
let renderQueue = Promise.resolve();

function loadMermaid() {
    mermaidPromise ??= import("mermaid").then((module) => module.default);
    return mermaidPromise;
}

// `mermaid.initialize` é global: renderizar um diagrama por vez evita que dois diagramas com temas diferentes
// (troca de tema no meio) se misturem.
function enqueue(task) {
    const run = renderQueue.then(task, task);
    renderQueue = run.catch(() => {});
    return run;
}

export default function MermaidDiagram({ chart }) {
    const reactId = useId();
    const { resolvedMode } = useColorMode();
    const [state, setState] = useState({ status: "loading" });

    useEffect(() => {
        let cancelled = false;
        // O id vira seletor CSS dentro do SVG: só letras, números e hífen.
        const id = `mermaid-${reactId.replace(/[^a-zA-Z0-9-]/g, "")}-${resolvedMode}`;

        enqueue(async () => {
            const mermaid = await loadMermaid();
            mermaid.initialize({
                startOnLoad: false,
                securityLevel: "strict",
                theme: resolvedMode === "night" ? "dark" : "default",
                fontFamily: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
            });
            try {
                const { svg } = await mermaid.render(id, chart);
                if (!cancelled) setState({ status: "ready", svg });
            } catch (error) {
                // Em caso de erro, o Mermaid deixa um elemento temporário solto no <body>.
                document.getElementById(`d${id}`)?.remove();
                document.getElementById(id)?.remove();
                if (!cancelled) setState({ status: "error", message: error?.message || String(error) });
            }
        });

        return () => {
            cancelled = true;
        };
    }, [chart, resolvedMode, reactId]);

    if (state.status === "error") {
        return (
            <div role="note" className="not-prose my-4 overflow-hidden rounded-xl border border-red-600/30 dark:border-red-400/30">
                <p className="border-b border-red-600/20 bg-red-600/8 px-4 py-2 text-[13px] font-semibold text-red-700 dark:border-red-400/20 dark:bg-red-400/10 dark:text-red-300">
                    Não foi possível desenhar o diagrama. Confira a sintaxe do bloco mermaid.
                </p>
                <pre className="m-0 overflow-x-auto bg-surface-2 px-4 py-3 font-mono text-[13px] leading-relaxed text-fg-soft">{chart}</pre>
            </div>
        );
    }

    if (state.status === "loading") {
        return (
            <div
                role="status"
                className="not-prose my-4 grid min-h-32 place-items-center rounded-xl border border-border bg-bg text-[13px] text-muted"
            >
                Desenhando diagrama…
            </div>
        );
    }

    return (
        <div
            role="img"
            aria-label="Diagrama"
            className="not-prose my-4 overflow-x-auto rounded-xl border border-border bg-bg p-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
            // SVG produzido pelo Mermaid em securityLevel "strict" (sanitizado pelo DOMPurify interno).
            dangerouslySetInnerHTML={{ __html: state.svg }}
        />
    );
}
