"use client";

import CommentItem from "components/discussions/CommentItem";
import DiscussionEvent from "components/discussions/DiscussionEvent";
import { buildCommentTree, buildTimeline } from "components/discussions/commentTree";

// Até este nível as respostas ficam recuadas embaixo do comentário respondido. Mais fundo que isso, o recuo para
// (senão o texto fica espremido no celular) e o cabeçalho passa a dizer "em resposta a Fulano".
const MAX_INDENT_DEPTH = 4;

/**
 * Linha do tempo da discussão: comentários diretos (com a cadeia de respostas abaixo de cada um) intercalados, pela
 * data, com os eventos do histórico (fechou, reabriu).
 *
 * Props: `comments` (lista plana da API), `events` (`discussion.events`), `discussionId`, `onChanged()`,
 * `isModeration`.
 */
export default function CommentThread({ comments = [], events = [], discussionId, onChanged, isModeration = false }) {
    const timeline = buildTimeline(buildCommentTree(comments, discussionId), events);
    return (
        <ol className="flex flex-col gap-4" aria-label="Comentários e histórico">
            {timeline.map((entry) =>
                entry.kind === "event" ? (
                    <li key={`event-${entry.event.id}`}>
                        <DiscussionEvent event={entry.event} />
                    </li>
                ) : (
                    <CommentNode key={entry.node.comment.id} node={entry.node} depth={0} onChanged={onChanged} isModeration={isModeration} />
                ),
            )}
        </ol>
    );
}

function CommentNode({ node, depth, onChanged, isModeration, parentName }) {
    const { comment, children } = node;
    const beyondIndent = depth > MAX_INDENT_DEPTH;
    const childDepth = depth + 1;
    const indentChildren = childDepth <= MAX_INDENT_DEPTH;

    return (
        <li className="flex flex-col gap-3">
            <CommentItem comment={comment} onChanged={onChanged} isModeration={isModeration} replyingToName={beyondIndent ? parentName : undefined} />

            {children.length > 0 && (
                <ol
                    className={indentChildren ? "ml-2 flex flex-col gap-3 border-l-2 border-border pl-3 sm:ml-4 sm:pl-5" : "flex flex-col gap-3"}
                    aria-label={`Respostas ao comentário de ${comment.author?.name ?? "comentário excluído"}`}
                >
                    {children.map((child) => (
                        <CommentNode
                            key={child.comment.id}
                            node={child}
                            depth={childDepth}
                            onChanged={onChanged}
                            isModeration={isModeration}
                            parentName={comment.deleted ? "comentário excluído" : comment.author?.name}
                        />
                    ))}
                </ol>
            )}
        </li>
    );
}
