"use client";

import { useState } from "react";
import { Button, FormControl, TextInput } from "@primer/react";
import FormError from "components/ui/FormError";
import MarkdownEditor from "components/markdown/MarkdownEditor";
import { AssigneeList, AssigneeMenu } from "components/discussions/AssigneeMenu";
import { useAssignees } from "hooks/discussions/useDiscussions";
import DateFields from "components/discussions/DateFields";
import { TagList } from "components/tags/TagLabel";
import TagMenu from "components/tags/TagMenu";
import { useTags } from "hooks/groups/useReferences";

export const TITLE_MAX_LENGTH = 200;
export const CONTENT_MAX_LENGTH = 50000;

// Formulário de discussão (criar ou editar). Na criação também vão atribuídos, tags e datas. `onSubmit(payload)` pode lançar o erro da
// API, que aparece no formulário. Na edição (`showAssignee={false}`) isso muda na própria página.
export default function DiscussionForm({ groupId, initialValues = {}, showAssignee = true, submitLabel, onSubmit, onSaveDraft, onCancel, saved }) {
    const [title, setTitle] = useState(initialValues.title ?? "");
    const [content, setContent] = useState(initialValues.content_md ?? "");
    const [pickedReferences, setPickedReferences] = useState([]);
    const [assigneeIds, setAssigneeIds] = useState(initialValues.assignee_ids ?? []);
    const { data: candidates } = useAssignees(groupId, { enabled: showAssignee });
    const candidatesById = new Map((candidates ?? []).map(({ user }) => [user.id, user]));
    const [tagIds, setTagIds] = useState([]);
    const { data: tags } = useTags(showAssignee ? groupId : null);
    const [dates, setDates] = useState({ start_date: "", end_date: "" });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    const [titleError, setTitleError] = useState(null);

    function handleSubmit(event) {
        event.preventDefault();
        submit(onSubmit);
    }

    async function submit(save) {
        if (!title.trim()) {
            setTitleError("Informe o título da discussão.");
            return;
        }
        setTitleError(null);
        setSubmitting(true);
        setError(null);
        try {
            const payload = { title: title.trim(), content_md: content, picked_references: pickedReferences };
            if (showAssignee) {
                payload.assignee_ids = assigneeIds;
                payload.tag_ids = tagIds;
                payload.start_date = dates.start_date || null;
                payload.end_date = dates.end_date || null;
            }
            await save(payload);
        } catch (submitError) {
            setError(submitError);
            setSubmitting(false);
        }
    }

    return (
        <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
            {/* Na criação: conteúdo à esquerda e, como na página da discussão, atribuídos, tags e datas na lateral. */}
            <div className={showAssignee ? "grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]" : "flex flex-col gap-5"}>
                <div className="flex min-w-0 flex-col gap-5">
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
                        saved={saved}
                        pickedReferences={pickedReferences}
                        onPickReference={(number) => setPickedReferences((numbers) => [...numbers, number])}
                        value={content}
                        onChange={setContent}
                        characterLimit={CONTENT_MAX_LENGTH}
                        minHeight={260}
                        placeholder="Contexto, proposta, alternativas… Diagramas em blocos ```mermaid."
                    />
                </div>

                {showAssignee && (
                    <aside className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 text-sm lg:self-start">
                        <div className="flex flex-col gap-2">
                            <div className="flex min-h-7 items-center justify-between gap-2">
                                <span className="eyebrow">Atribuídos</span>
                                <AssigneeMenu groupId={groupId} selectedIds={assigneeIds} onChange={setAssigneeIds} />
                            </div>
                            <AssigneeList assignees={assigneeIds.map((id) => candidatesById.get(id)).filter(Boolean)} />
                        </div>
                        <div className="flex flex-col gap-2">
                            <div className="flex min-h-7 items-center justify-between gap-2">
                                <span className="eyebrow">Tags</span>
                                <TagMenu groupId={groupId} selectedIds={tagIds} onChange={setTagIds} />
                            </div>
                            <TagList tags={(tags ?? []).filter((tag) => tagIds.includes(tag.id))} emptyText="Sem tags" />
                        </div>
                        <div className="flex flex-col gap-2">
                            <span className="eyebrow">Datas</span>
                            <DateFields value={dates} onChange={setDates} stacked />
                        </div>
                    </aside>
                )}
            </div>

            <FormError error={error} />

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {onCancel && (
                    <Button type="button" onClick={onCancel} disabled={submitting}>
                        Cancelar
                    </Button>
                )}
                {onSaveDraft && (
                    <Button type="button" onClick={() => submit(onSaveDraft)} disabled={submitting}>
                        Salvar rascunho
                    </Button>
                )}
                <Button type="submit" variant="primary" loading={submitting}>
                    {submitLabel}
                </Button>
            </div>
        </form>
    );
}
