"use client";

import { useState } from "react";
import { Button } from "@primer/react";
import { api } from "lib/api";
import FormError from "components/ui/FormError";
import MarkdownEditor from "components/markdown/MarkdownEditor";

// Novo comentário. `onCreated()` é chamado depois de enviar (a página recarrega comentários e discussão).
export default function CommentComposer({ discussionId, onCreated }) {
    const [content, setContent] = useState("");
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);

    async function send() {
        if (!content.trim() || sending) return;
        setSending(true);
        setError(null);
        try {
            await api(`/api/v1/discussions/${discussionId}/comments`, { method: "POST", body: { content_md: content } });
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
                label="Novo comentário"
                value={content}
                onChange={setContent}
                minHeight={140}
                characterLimit={20000}
                placeholder="Escreva um comentário em Markdown…"
                caption="Aceita Markdown e diagramas em blocos ```mermaid. Ctrl+Enter envia."
                onSubmitShortcut={send}
            />
            <FormError error={error} />
            <div className="flex justify-end">
                <Button type="submit" variant="primary" loading={sending} disabled={!content.trim()}>
                    Comentar
                </Button>
            </div>
        </form>
    );
}
