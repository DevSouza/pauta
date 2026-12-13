"use client";

import { useState } from "react";
import { Button } from "@primer/react";
import { ReplyIcon } from "@primer/octicons-react";
import { api } from "lib/api";
import { toggleTask } from "lib/markdownText";
import FormError from "components/ui/FormError";
import ConfirmDialog from "components/ui/ConfirmDialog";
import MarkdownEditor from "components/markdown/MarkdownEditor";
import MarkdownView from "components/markdown/MarkdownView";
import CommentComposer from "components/discussions/CommentComposer";
import PostHeader from "components/discussions/PostHeader";

// Um comentário, com edição no lugar, exclusão e resposta (conforme `comment.permissions` vindas da API).
// `onChanged()` é chamado depois de editar, excluir ou responder, para a página recarregar a lista.
// `replyingToName` aparece no cabeçalho quando a resposta já não fica recuada embaixo do comentário respondido
// (cadeias muito profundas, ver CommentThread).
export default function CommentItem({ comment, onChanged, isModeration = false, replyingToName }) {
    const [editing, setEditing] = useState(false);
    const [replying, setReplying] = useState(false);
    const [draft, setDraft] = useState(comment.content_md ?? "");
    const [pickedReferences, setPickedReferences] = useState([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(false);

    // Excluído, mas mantido porque tem respostas: só marca o lugar na conversa.
    if (comment.deleted) {
        return (
            <p className="rounded-xl border border-dashed border-border-strong bg-surface-2 px-4 py-2.5 text-[13px] text-muted">
                Comentário excluído.
            </p>
        );
    }

    const { can_edit: canEdit, can_delete: canDelete, can_reply: canReply } = comment.permissions ?? {};
    const authorName = comment.author?.name ?? "alguém";

    async function saveTask(line, checked) {
        const content = toggleTask(comment.content_md, line, checked);
        if (content === null) return;
        try {
            await api(`/api/v1/comments/${comment.id}`, {
                method: "PATCH",
                body: { content_md: content, base_revision: comment.revisions_count },
            });
        } finally {
            await onChanged?.();
        }
    }

    async function save() {
        setSaving(true);
        setError(null);
        try {
            await api(`/api/v1/comments/${comment.id}`, { method: "PATCH", body: { content_md: draft, picked_references: pickedReferences } });
            setEditing(false);
            await onChanged?.();
        } catch (saveError) {
            setError(saveError);
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="flex flex-col gap-3">
            <article
                id={`post-${comment.id}`}
                className="scroll-mt-24 flex flex-col gap-2 rounded-xl border border-border bg-surface"
                aria-label={`Comentário de ${authorName}`}
            >
                <PostHeader
                    author={comment.author}
                    createdAt={comment.created_at}
                    postId={comment.id}
                    edited={comment.edited}
                    editedAt={comment.edited_at}
                    extra={
                        replyingToName && (
                            <span className="inline-flex items-center gap-1">
                                · <ReplyIcon size={12} /> em resposta a {replyingToName}
                            </span>
                        )
                    }
                    actionsLabel="Ações do comentário"
                    actions={
                        editing
                            ? []
                            : [
                                  canEdit && {
                                      label: "Editar",
                                      onSelect: () => {
                                          setDraft(comment.content_md);
                                          setPickedReferences([]);
                                          setEditing(true);
                                      },
                                  },
                                  canDelete && {
                                      label: isModeration && !canEdit ? "Remover (moderação)" : "Excluir",
                                      danger: true,
                                      onSelect: () => setConfirmDelete(true),
                                  },
                              ].filter(Boolean)
                    }
                />

                <div className="px-4 pb-3">
                    {editing ? (
                        <div className="flex flex-col gap-3 pt-1">
                            <MarkdownEditor
                                label="Editar comentário"
                                saved={comment}
                                pickedReferences={pickedReferences}
                                onPickReference={(number) => setPickedReferences((numbers) => [...numbers, number])}
                                hideLabel
                                value={draft}
                                onChange={setDraft}
                                minHeight={120}
                                characterLimit={20000}
                                onSubmitShortcut={save}
                                autoFocus
                            />
                            <FormError error={error} />
                            <div className="flex justify-end gap-2">
                                <Button onClick={() => setEditing(false)} disabled={saving}>
                                    Cancelar
                                </Button>
                                <Button variant="primary" onClick={save} loading={saving} disabled={!draft.trim()}>
                                    Salvar comentário
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <MarkdownView
                            content={comment.content_md}
                            references={comment.references}
                            mentions={comment.mentions}
                            onToggleTask={canEdit ? saveTask : undefined}
                        />
                    )}
                </div>

                {canReply && !editing && !replying && (
                    <footer className="flex justify-start border-t border-border px-2 py-1">
                        <Button variant="invisible" size="small" leadingVisual={ReplyIcon} onClick={() => setReplying(true)}>
                            Responder
                        </Button>
                    </footer>
                )}
            </article>

            {replying && (
                <div className="rounded-xl border border-border bg-surface-2 p-3">
                    <CommentComposer
                        discussionId={comment.discussion_id}
                        parentId={comment.id}
                        replyingTo={authorName}
                        autoFocus
                        onCancel={() => setReplying(false)}
                        onCreated={async () => {
                            setReplying(false);
                            await onChanged?.();
                        }}
                    />
                </div>
            )}

            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Excluir comentário"
                description="O texto some da discussão para todos os membros. Se houver respostas, elas continuam, abaixo de um aviso de comentário excluído. Não dá para desfazer."
                confirmLabel="Excluir comentário"
                onConfirm={async () => {
                    await api(`/api/v1/comments/${comment.id}`, { method: "DELETE" });
                    await onChanged?.();
                }}
            />
        </div>
    );
}
