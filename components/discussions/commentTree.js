// Monta a árvore de comentários a partir da lista plana da API (ordem cronológica, cada item com parent_id).
// Módulo puro, testado em tests/unit/commentTree.test.js.
//
//   buildCommentTree(comments, discussionId) → [{ comment, children: [{ comment, children: [...] }] }]
//
// Comentários diretos na discussão (parent_id = discussionId) ficam na raiz. Um comentário cujo pai não veio na lista
// também vai para a raiz, para nunca sumir da tela. A ordem cronológica é mantida em cada nível.
export function buildCommentTree(comments = [], discussionId) {
    const nodes = new Map(comments.map((comment) => [comment.id, { comment, children: [] }]));
    const roots = [];

    for (const comment of comments) {
        const node = nodes.get(comment.id);
        const parent = comment.parent_id !== discussionId ? nodes.get(comment.parent_id) : null;
        if (parent && parent !== node) parent.children.push(node);
        else roots.push(node);
    }

    return roots;
}

// Linha do tempo da discussão: comentários de primeiro nível (com as respostas penduradas neles) intercalados com os
// eventos do histórico (fechou, reabriu), pela data. Em empate, o comentário vem antes do evento.
//
//   buildTimeline(tree, events) → [{ kind: "comment", node } | { kind: "event", event }]
export function buildTimeline(tree = [], events = []) {
    const items = [
        ...tree.map((node, index) => ({ kind: "comment", node, at: new Date(node.comment.created_at).getTime(), order: 0, index })),
        ...events.map((event, index) => ({ kind: "event", event, at: new Date(event.created_at).getTime(), order: 1, index })),
    ];
    items.sort((a, b) => a.at - b.at || a.order - b.order || a.index - b.index);
    return items.map(({ kind, node, event }) => (kind === "comment" ? { kind, node } : { kind, event }));
}

// Total de respostas (em qualquer nível) abaixo de um nó, sem contar comentários excluídos.
export function countReplies(node) {
    return node.children.reduce((total, child) => total + (child.comment.deleted ? 0 : 1) + countReplies(child), 0);
}
