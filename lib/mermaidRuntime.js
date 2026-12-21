// Mermaid no navegador, compartilhado entre a página (components/markdown/MermaidDiagram.js) e a exportação para PDF
// (lib/mermaidImage.js). A biblioteca é pesada (~1 MB): só é baixada quando alguém precisa (import dinâmico).
//
// `mermaid.initialize` é global: renderizar um diagrama por vez (`enqueue`) evita que dois diagramas com temas
// diferentes se misturem, como na troca de tema ou numa exportação com a página aberta.

let mermaidPromise;
let renderQueue = Promise.resolve();

export function loadMermaid() {
    mermaidPromise ??= import("mermaid").then((module) => module.default);
    return mermaidPromise;
}

export function enqueue(task) {
    const run = renderQueue.then(task, task);
    renderQueue = run.catch(() => {});
    return run;
}
