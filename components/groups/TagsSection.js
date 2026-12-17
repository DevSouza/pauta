"use client";

import { useState } from "react";
import { Button, IconButton, TextInput } from "@primer/react";
import { PencilIcon, TrashIcon } from "@primer/octicons-react";
import ConfirmDialog from "components/ui/ConfirmDialog";
import FormError from "components/ui/FormError";
import ColorPicker from "components/tags/ColorPicker";
import TagLabel from "components/tags/TagLabel";
import { useTags } from "hooks/groups/useReferences";
import { api } from "lib/api";
import { randomTagColor } from "lib/tagColors";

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
                                    <span className="flex gap-1">
                                        {/* O aria-label vira a dica (tooltip) do IconButton. */}
                                        <IconButton
                                            icon={PencilIcon}
                                            size="small"
                                            variant="invisible"
                                            aria-label={`Editar tag ${tag.name}`}
                                            onClick={() => setEditing(tag.id)}
                                        />
                                        <IconButton
                                            icon={TrashIcon}
                                            size="small"
                                            variant="invisible"
                                            aria-label={`Excluir tag ${tag.name}`}
                                            onClick={() => setRemoving(tag)}
                                            className="hover:text-red-600! dark:hover:text-red-400!"
                                        />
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
    // Tag nova começa com uma cor sorteada (e ganha outra a cada tag adicionada); a edição mantém a cor da tag.
    const [color, setColor] = useState(() => initial?.color ?? randomTagColor());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setError(null);
        try {
            await onSubmit({ name, color });
            if (!initial) {
                setName("");
                setColor(randomTagColor());
            }
        } catch (submitError) {
            setError(submitError);
        } finally {
            setSaving(false);
        }
    }

    return (
        <form className="flex w-full flex-col gap-2" onSubmit={handleSubmit}>
            {/* Nome, cor, prévia e botões numa linha só (quebra no celular, se não couber). */}
            <div className="flex flex-wrap items-center gap-2">
                <TextInput
                    aria-label="Nome da tag"
                    placeholder="Nome da tag"
                    maxLength={30}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                />
                <ColorPicker value={color} onChange={setColor} />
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
