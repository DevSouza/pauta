"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, RelativeTime } from "@primer/react";
import { TrashIcon } from "@primer/octicons-react";
import { mutate as globalMutate } from "swr";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import PageHeader from "components/ui/PageHeader";
import { GROUPS_KEY, useTrash } from "hooks/groups/useGroups";
import { api } from "lib/api";

// Grupos excluídos que o usuário (Administrador) ainda pode restaurar.
export default function TrashPage() {
    const router = useRouter();
    const { data: groups, error, isLoading, mutate } = useTrash();
    const [restoringId, setRestoringId] = useState(null);
    const [actionError, setActionError] = useState(null);

    async function restore(group) {
        setRestoringId(group.id);
        setActionError(null);
        try {
            await api(`/api/v1/groups/${group.id}/restore`, { method: "POST" });
            await Promise.all([mutate(), globalMutate(GROUPS_KEY)]);
            router.push(`/grupos/${group.id}`);
        } catch (err) {
            setActionError(err);
            setRestoringId(null);
        }
    }

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Lixeira"
                description="Grupos excluídos dos quais você é Administrador. Eles podem ser restaurados em até 30 dias; depois, são apagados de vez."
            />

            {isLoading && <LoadingState />}
            <FormError error={error || actionError} />

            {groups?.length === 0 && (
                <EmptyState icon={TrashIcon} title="A lixeira está vazia" description="Grupos excluídos aparecem aqui por 30 dias." />
            )}

            {groups?.length > 0 && (
                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                    {groups.map((group) => (
                        <li key={group.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="truncate font-semibold text-fg">{group.name}</span>
                                <span className="text-[13px] text-muted">
                                    Excluído por {group.deleted_by?.name ?? "alguém"} <RelativeTime date={new Date(group.deleted_at)} lang="pt-BR" />
                                    {" · "}
                                    <strong
                                        className={`font-semibold ${group.days_remaining <= 3 ? "text-red-600 dark:text-red-400" : "text-fg-soft"}`}
                                    >
                                        {group.days_remaining === 1 ? "1 dia restante" : `${group.days_remaining} dias restantes`}
                                    </strong>
                                </span>
                            </div>
                            <Button onClick={() => restore(group)} loading={restoringId === group.id} className="shrink-0">
                                Restaurar
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
