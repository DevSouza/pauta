"use client";

import { useState } from "react";
import { ActionList, ActionMenu, Button, IconButton, RelativeTime } from "@primer/react";
import { KebabHorizontalIcon } from "@primer/octicons-react";
import { api } from "lib/api";
import FormError from "components/ui/FormError";
import ConfirmDialog from "components/ui/ConfirmDialog";
import MarkdownEditor from "components/markdown/MarkdownEditor";
import MarkdownView from "components/markdown/MarkdownView";
import UserName from "components/discussions/UserName";

// Um comentário, com edição no lugar e exclusão (conforme `comment.permissions` vindas da API).
// `onChanged()` é chamado depois de editar ou excluir, para a página recarregar a lista.
export default function CommentItem({ comment, onChanged, isModeration = false }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(comment.content_md);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(false);

    const { can_edit: canEdit, can_delete: canDelete } = comment.permissions ?? {};

    async function save() {
        setSaving(true);
        setError(null);
        try {
            await api(`/api/v1/comments/${comment.id}`, { method: "PATCH", body: { content_md: draft } });
            setEditing(false);
            await onChanged?.();
        } catch (saveError) {
            setError(saveError);
        } finally {
            setSaving(false);
        }
    }

    return (
        <article
            className="flex flex-col gap-2 rounded-xl border border-border bg-surface"
            aria-label={`Comentário de ${comment.author?.name ?? "alguém"}`}
        >
            <header className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <UserName user={comment.author} withAvatar />
                    <span>
                        <RelativeTime date={new Date(comment.created_at)} lang="pt-BR" />
                    </span>
                    {comment.edited && <span title={new Date(comment.updated_at).toLocaleString("pt-BR")}>· editado</span>}
                </span>

                {(canEdit || canDelete) && !editing && (
                    <ActionMenu>
                        <ActionMenu.Anchor>
                            <IconButton icon={KebabHorizontalIcon} variant="invisible" size="small" aria-label="Ações do comentário" />
                        </ActionMenu.Anchor>
                        <ActionMenu.Overlay>
                            <ActionList>
                                {canEdit && (
                                    <ActionList.Item
                                        onSelect={() => {
                                            setDraft(comment.content_md);
                                            setEditing(true);
                                        }}
                                    >
                                        Editar
                                    </ActionList.Item>
                                )}
                                {canDelete && (
                                    <ActionList.Item variant="danger" onSelect={() => setConfirmDelete(true)}>
                                        {isModeration && !canEdit ? "Remover (moderação)" : "Excluir"}
                                    </ActionList.Item>
                                )}
                            </ActionList>
                        </ActionMenu.Overlay>
                    </ActionMenu>
                )}
            </header>

            <div className="px-4 pb-3">
                {editing ? (
                    <div className="flex flex-col gap-3 pt-1">
                        <MarkdownEditor
                            label="Editar comentário"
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
                    <MarkdownView content={comment.content_md} />
                )}
            </div>

            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Excluir comentário"
                description="O comentário some da discussão para todos os membros. Não dá para desfazer."
                confirmLabel="Excluir comentário"
                onConfirm={async () => {
                    await api(`/api/v1/comments/${comment.id}`, { method: "DELETE" });
                    await onChanged?.();
                }}
            />
        </article>
    );
}
