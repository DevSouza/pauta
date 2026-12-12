"use client";

import { useState } from "react";
import { Button } from "@primer/react";
import { api } from "lib/api";
import FormError from "components/ui/FormError";
import MarkdownEditor from "components/markdown/MarkdownEditor";

// Novo comentário na discussão ou, com `parentId`, resposta a um comentário (cadeia de respostas).
// `onCreated()` é chamado depois de enviar (a página recarrega comentários e discussão). Com `onCancel`, aparece o
// botão Cancelar (usado na resposta, que abre embaixo do comentário).
export default function CommentComposer({ discussionId, parentId, replyingTo, onCreated, onCancel, autoFocus = false }) {
    const [content, setContent] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const isReply = Boolean(parentId);

    async function send() {
        if (!content.trim() || sending) return;
        setSending(true);
        setError(null);
        try {
            await api(`/api/v1/discussions/${discussionId}/comments`, {
                method: "POST",
                body: { content_md: content, ...(isReply ? { parent_id: parentId } : {}) },
            });
            setContent("");
            await onCreated?.();
        } catch (sendError) {
            setError(sendError);
        } finally {
            setSending(false);
        }
    }

    return (
        <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                send();
            }}
        >
            <MarkdownEditor
                label={isReply ? `Responder${replyingTo ? ` a ${replyingTo}` : ""}` : "Novo comentário"}
                hideLabel={isReply}
                value={content}
                onChange={setContent}
                minHeight={isReply ? 100 : 140}
                characterLimit={20000}
                placeholder={isReply ? "Escreva sua resposta em Markdown…" : "Escreva um comentário em Markdown…"}
                caption="Aceita Markdown e diagramas em blocos ```mermaid. Ctrl+Enter envia."
                onSubmitShortcut={send}
                autoFocus={autoFocus}
            />
            <FormError error={error} />
            <div className="flex justify-end gap-2">
                {onCancel && (
                    <Button onClick={onCancel} disabled={sending}>
                        Cancelar
                    </Button>
                )}
                <Button type="submit" variant="primary" loading={sending} disabled={!content.trim()}>
                    {isReply ? "Responder" : "Comentar"}
                </Button>
            </div>
        </form>
    );
}
