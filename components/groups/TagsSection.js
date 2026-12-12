"use client";

import { useState } from "react";
import { Button, Select, TextInput } from "@primer/react";
import ConfirmDialog from "components/ui/ConfirmDialog";
import FormError from "components/ui/FormError";
import TagLabel from "components/tags/TagLabel";
import { useTags } from "hooks/groups/useReferences";
import { api } from "lib/api";
import { TAG_COLORS } from "lib/tagColors";

// Cadastro das tags do grupo (Configurações, só Administradores).
export default function TagsSection({ group }) {
    const { data: tags, error, mutate } = useTags(group.id);
    const [editing, setEditing] = useState(null); // id da tag em edição
    const [removing, setRemoving] = useState(null);
    const readOnly = Boolean(group.archived_at);
    const base = `/api/v1/groups/${group.id}/tags`;

    return (
        <section className="card flex flex-col gap-5 p-5 sm:p-6">
            <header className="flex flex-col gap-1">
                <h2 className="text-lg">Tags</h2>
                <p className="text-sm text-muted">Use tags para classificar as discussões do grupo.</p>
            </header>
            <FormError error={error} />

            {!readOnly && (
                <TagForm
                    submitLabel="Adicionar tag"
                    onSubmit={async (body) => {
                        await api(base, { method: "POST", body });
                        await mutate();
                    }}
                />
            )}

            <ul className="flex flex-col divide-y divide-border">
                {tags?.map((tag) => (
                    <li key={tag.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        {editing === tag.id ? (
                            <TagForm
                                initial={tag}
                                submitLabel="Salvar"
                                onCancel={() => setEditing(null)}
                                onSubmit={async (body) => {
                                    await api(`${base}/${tag.id}`, { method: "PATCH", body });
                                    await mutate();
                                    setEditing(null);
                                }}
                            />
                        ) : (
                            <>
                                <TagLabel tag={tag} />
                                {!readOnly && (
                                    <span className="flex gap-2">
                                        <Button size="small" onClick={() => setEditing(tag.id)} aria-label={`Editar tag ${tag.name}`}>
                                            Editar
                                        </Button>
                                        <Button size="small" variant="danger" onClick={() => setRemoving(tag)} aria-label={`Excluir tag ${tag.name}`}>
                                            Excluir
                                        </Button>
                                    </span>
                                )}
                            </>
                        )}
                    </li>
                ))}
            </ul>
            {tags?.length === 0 && <p className="text-sm text-muted">Nenhuma tag cadastrada.</p>}

            <ConfirmDialog
                open={Boolean(removing)}
                onClose={() => setRemoving(null)}
                title="Excluir tag"
                description={`A tag "${removing?.name}" sai de todas as discussões em que está.`}
                confirmLabel="Excluir tag"
                onConfirm={async () => {
                    await api(`${base}/${removing.id}`, { method: "DELETE" });
                    await mutate();
                }}
            />
        </section>
    );
}

function TagForm({ initial, submitLabel, onSubmit, onCancel }) {
    const [name, setName] = useState(initial?.name ?? "");
    const [color, setColor] = useState(initial?.color ?? "blue");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setError(null);
        try {
            await onSubmit({ name, color });
            if (!initial) setName("");
        } catch (submitError) {
            setError(submitError);
        } finally {
            setSaving(false);
        }
    }

    return (
        <form className="flex w-full flex-col gap-2" onSubmit={handleSubmit}>
            <div className="flex flex-wrap items-center gap-2">
                <TextInput
                    aria-label="Nome da tag"
                    placeholder="Nome da tag"
                    maxLength={30}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                />
                <Select aria-label="Cor da tag" value={color} onChange={(event) => setColor(event.target.value)}>
                    {Object.entries(TAG_COLORS).map(([key, label]) => (
                        <Select.Option key={key} value={key}>
                            {label}
                        </Select.Option>
                    ))}
                </Select>
                <TagLabel tag={{ name: name.trim() || "prévia", color }} />
                <span className="flex gap-2">
                    <Button type="submit" variant={initial ? "primary" : "default"} loading={saving} disabled={!name.trim()}>
                        {submitLabel}
                    </Button>
                    {onCancel && <Button onClick={onCancel}>Cancelar</Button>}
                </span>
            </div>
            <FormError error={error} />
        </form>
    );
}
