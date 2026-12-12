"use client";

import { useId, useState } from "react";
import { Button, FormControl, TextInput } from "@primer/react";
import FormError from "components/ui/FormError";
import MarkdownEditor from "components/markdown/MarkdownEditor";
import { AssigneeList, AssigneeMenu } from "components/discussions/AssigneeMenu";
import { useAssignees } from "hooks/discussions/useDiscussions";

export const TITLE_MAX_LENGTH = 200;
export const CONTENT_MAX_LENGTH = 50000;

// Formulário de discussão (criar ou editar). `onSubmit({ title, content_md, assignee_ids? })` pode lançar o erro da
// API, que aparece no formulário. Na edição (`showAssignee={false}`) as atribuições mudam na própria página.
export default function DiscussionForm({ groupId, initialValues = {}, showAssignee = true, submitLabel, onSubmit, onCancel }) {
    const [title, setTitle] = useState(initialValues.title ?? "");
    const [content, setContent] = useState(initialValues.content_md ?? "");
    const [assigneeIds, setAssigneeIds] = useState(initialValues.assignee_ids ?? []);
    const { data: candidates } = useAssignees(groupId, { enabled: showAssignee });
    const candidatesById = new Map((candidates ?? []).map(({ user }) => [user.id, user]));
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    const [titleError, setTitleError] = useState(null);
    const ids = useId();

    async function handleSubmit(event) {
        event.preventDefault();
        if (!title.trim()) {
            setTitleError("Informe o título da discussão.");
            return;
        }
        setTitleError(null);
        setSubmitting(true);
        setError(null);
        try {
            const payload = { title: title.trim(), content_md: content };
            if (showAssignee) payload.assignee_ids = assigneeIds;
            await onSubmit(payload);
        } catch (submitError) {
            setError(submitError);
            setSubmitting(false);
        }
    }

    return (
        <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
            <FormControl required>
                <FormControl.Label>Título</FormControl.Label>
                <TextInput
                    block
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    maxLength={TITLE_MAX_LENGTH}
                    placeholder="Ex.: Fluxo de aprovação de reembolsos"
                    autoFocus={!initialValues.title}
                    validationStatus={titleError ? "error" : undefined}
                />
                {titleError ? (
                    <FormControl.Validation variant="error">{titleError}</FormControl.Validation>
                ) : (
                    <FormControl.Caption>Um resumo curto do assunto ou da decisão a tomar.</FormControl.Caption>
                )}
            </FormControl>

            <MarkdownEditor
                label="Conteúdo"
                value={content}
                onChange={setContent}
                characterLimit={CONTENT_MAX_LENGTH}
                minHeight={260}
                placeholder="Contexto, proposta, alternativas… Diagramas em blocos ```mermaid."
            />

            {showAssignee && (
                <div className="flex flex-col gap-2" role="group" aria-labelledby={`${ids}-assignees`}>
                    <span id={`${ids}-assignees`} className="text-sm font-semibold text-fg">
                        Atribuídos
                    </span>
                    <AssigneeList
                        assignees={assigneeIds.map((id) => candidatesById.get(id)).filter(Boolean)}
                        emptyText="Ninguém atribuído por enquanto"
                    />
                    <div>
                        <AssigneeMenu groupId={groupId} selectedIds={assigneeIds} onChange={setAssigneeIds} />
                    </div>
                    <span className="text-[13px] text-muted">
                        Quem vai conduzir a discussão até a decisão. Até 10 pessoas, com papel de Comentarista ou acima.
                    </span>
                </div>
            )}

            <FormError error={error} />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {onCancel && (
                    <Button type="button" onClick={onCancel} disabled={submitting}>
                        Cancelar
                    </Button>
                )}
                <Button type="submit" variant="primary" loading={submitting}>
                    {submitLabel}
                </Button>
            </div>
        </form>
    );
}
