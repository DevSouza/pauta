"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button, Flash, FormControl, Textarea, TextInput } from "@primer/react";
import { ArchiveIcon, TrashIcon } from "@primer/octicons-react";
import { mutate as globalMutate } from "swr";
import TagsSection from "components/groups/TagsSection";
import ConfirmDialog from "components/ui/ConfirmDialog";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { GROUPS_KEY, groupKey, TRASH_KEY, useGroup } from "hooks/groups/useGroups";
import { api } from "lib/api";

const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;

// Configurações do grupo (Administradores): editar, arquivar/desarquivar e excluir (lixeira).
export default function GroupSettingsPage() {
    const { groupId } = useParams();
    const { data: group, mutate } = useGroup(groupId);

    if (!group) return <LoadingState />;

    if (group.role !== "admin") {
        return (
            <EmptyState
                title="Só Administradores mudam as configurações"
                description="Peça a um Administrador do grupo se precisar editar, arquivar ou excluir o grupo."
                primaryAction={{ label: "Voltar para o grupo", href: `/grupos/${group.id}` }}
            />
        );
    }

    async function refresh(updated) {
        await mutate(updated, { revalidate: false });
        await globalMutate(GROUPS_KEY);
    }

    return (
        <div className="flex max-w-3xl flex-col gap-10">
            {/* key: o formulário recomeça com os valores salvos quando o grupo muda (ex.: depois de desarquivar). */}
            <EditSection key={`${group.updated_at}-${group.archived_at}`} group={group} onSaved={refresh} />
            <TagsSection group={group} />
            <ArchiveSection group={group} onChange={refresh} />
            <DeleteSection group={group} />
        </div>
    );
}

function Section({ title, description, children, danger = false }) {
    return (
        <section className={`card flex flex-col gap-5 p-5 sm:p-6 ${danger ? "border-red-500/40" : ""}`}>
            <header className="flex flex-col gap-1">
                <h2 className="text-lg">{title}</h2>
                {description && <p className="text-sm text-muted">{description}</p>}
            </header>
            {children}
        </section>
    );
}

function EditSection({ group, onSaved }) {
    const [name, setName] = useState(group.name);
    const [description, setDescription] = useState(group.description);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    const readOnly = Boolean(group.archived_at);
    const changed = name.trim() !== group.name || description.trim() !== group.description;

    async function handleSubmit(event) {
        event.preventDefault();
        setSaving(true);
        setError(null);
        setSaved(false);
        try {
            const updated = await api(`/api/v1/groups/${group.id}`, { method: "PATCH", body: { name, description } });
            await onSaved(updated);
            setSaved(true);
        } catch (err) {
            setError(err);
        } finally {
            setSaving(false);
        }
    }

    return (
        <Section title="Dados do grupo" description={readOnly ? "Desarquive o grupo para editar." : undefined}>
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                <FormControl required disabled={readOnly}>
                    <FormControl.Label>Nome</FormControl.Label>
                    <TextInput block value={name} maxLength={NAME_MAX} onChange={(event) => setName(event.target.value)} />
                </FormControl>
                <FormControl disabled={readOnly}>
                    <FormControl.Label>Descrição</FormControl.Label>
                    <Textarea
                        block
                        rows={3}
                        resize="vertical"
                        value={description}
                        maxLength={DESCRIPTION_MAX}
                        onChange={(event) => setDescription(event.target.value)}
                    />
                </FormControl>
                <FormError error={error} />
                {saved && !changed && <Flash variant="success">Alterações salvas.</Flash>}
                <div>
                    <Button type="submit" variant="primary" loading={saving} disabled={readOnly || !changed || !name.trim()}>
                        Salvar alterações
                    </Button>
                </div>
            </form>
        </Section>
    );
}

function ArchiveSection({ group, onChange }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const archived = Boolean(group.archived_at);

    async function unarchive() {
        setBusy(true);
        setError(null);
        try {
            await onChange(await api(`/api/v1/groups/${group.id}/archive`, { method: "DELETE" }));
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Section
            title={archived ? "Grupo arquivado" : "Arquivar grupo"}
            description={
                archived
                    ? "O grupo está somente leitura. Desarquive para voltar a criar, editar e comentar discussões."
                    : "O grupo fica somente leitura para todos, inclusive Administradores: ninguém cria, edita ou comenta discussões, e não há convites novos. Dá para desarquivar quando quiser."
            }
        >
            <FormError error={error} />
            <div>
                {archived ? (
                    <Button onClick={unarchive} loading={busy}>
                        Desarquivar grupo
                    </Button>
                ) : (
                    <Button leadingVisual={ArchiveIcon} onClick={() => setConfirming(true)}>
                        Arquivar grupo
                    </Button>
                )}
            </div>
            <ConfirmDialog
                open={confirming}
                onClose={() => setConfirming(false)}
                title="Arquivar grupo"
                description={`"${group.name}" vai ficar somente leitura até alguém desarquivar.`}
                confirmLabel="Arquivar grupo"
                danger={false}
                onConfirm={async () => {
                    await onChange(await api(`/api/v1/groups/${group.id}/archive`, { method: "POST" }));
                }}
            />
        </Section>
    );
}

function DeleteSection({ group }) {
    const router = useRouter();
    const [confirming, setConfirming] = useState(false);

    return (
        <Section
            danger
            title="Excluir grupo"
            description="O grupo vai para a lixeira e some para todos os membros. Qualquer Administrador pode restaurá-lo em até 30 dias; depois disso, ele é apagado de vez com todas as discussões. Convites pendentes são cancelados."
        >
            <div>
                <Button variant="danger" leadingVisual={TrashIcon} onClick={() => setConfirming(true)}>
                    Excluir grupo
                </Button>
            </div>
            <ConfirmDialog
                open={confirming}
                onClose={() => setConfirming(false)}
                title="Excluir grupo"
                description="O grupo vai para a lixeira por 30 dias. Durante esse prazo, qualquer Administrador pode restaurá-lo."
                confirmText={group.name}
                confirmLabel="Excluir grupo"
                onConfirm={async () => {
                    await api(`/api/v1/groups/${group.id}`, { method: "DELETE", body: { confirm_name: group.name } });
                    await Promise.all([
                        globalMutate(GROUPS_KEY),
                        globalMutate(TRASH_KEY),
                        globalMutate(groupKey(group.id), undefined, { revalidate: false }),
                    ]);
                    router.push("/lixeira");
                }}
            />
        </Section>
    );
}
