"use client";

import { useState } from "react";
import { Button } from "@primer/react";
import { CheckCircleIcon } from "@primer/octicons-react";
import { api } from "lib/api";
import FormError from "components/ui/FormError";
import MarkdownEditor from "components/markdown/MarkdownEditor";

// Novo comentário na discussão ou, com `parentId`, resposta a um comentário (cadeia de respostas).
// `onCreated()` é chamado depois de enviar (a página recarrega comentários e discussão). Com `onCancel`, aparece o
// botão Cancelar (usado na resposta, que abre embaixo do comentário).
//
// Com `canClose` e `onClose()` (só no campo principal da discussão), aparece ao lado de "Comentar" o botão de fechar,
// como no GitHub: "Fechar discussão" com o campo vazio, ou "Comentar e fechar" com texto escrito (envia o comentário e
// depois fecha). `closing` mostra o carregamento enquanto o status muda.
export default function CommentComposer({
    discussionId,
    parentId,
    replyingTo,
    onCreated,
    onCancel,
    autoFocus = false,
    canClose = false,
    closing = false,
    onClose,
}) {
    const [content, setContent] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const isReply = Boolean(parentId);
    const hasText = Boolean(content.trim());
    const showClose = canClose && !isReply && Boolean(onClose);

    // Envia o comentário. Devolve true se deu certo (para "Comentar e fechar" só fechar depois do comentário salvo).
    async function send() {
        if (!hasText || sending) return false;
        setSending(true);
        setError(null);
        try {
            await api(`/api/v1/discussions/${discussionId}/comments`, {
                method: "POST",
                body: { content_md: content, ...(isReply ? { parent_id: parentId } : {}) },
            });
            setContent("");
            await onCreated?.();
            return true;
        } catch (sendError) {
            setError(sendError);
            return false;
        } finally {
            setSending(false);
        }
    }

    async function close() {
        if (hasText && !(await send())) return;
        await onClose();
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
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {onCancel && (
                    <Button onClick={onCancel} disabled={sending}>
                        Cancelar
                    </Button>
                )}
                {showClose && (
                    <Button leadingVisual={CheckCircleIcon} onClick={close} loading={closing} disabled={sending}>
                        {hasText ? "Comentar e fechar" : "Fechar discussão"}
                    </Button>
                )}
                <Button type="submit" variant="primary" loading={sending} disabled={!hasText || closing}>
                    {isReply ? "Responder" : "Comentar"}
                </Button>
            </div>
        </form>
    );
}
