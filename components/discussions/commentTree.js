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

// Total de respostas (em qualquer nível) abaixo de um nó, sem contar comentários excluídos.
export function countReplies(node) {
    return node.children.reduce((total, child) => total + (child.comment.deleted ? 0 : 1) + countReplies(child), 0);
}
