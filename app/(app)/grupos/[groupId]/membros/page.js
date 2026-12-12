"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ActionList, ActionMenu, Button, IconButton } from "@primer/react";
import { KebabHorizontalIcon, SignOutIcon } from "@primer/octicons-react";
import { mutate as globalMutate } from "swr";
import InviteForm from "components/groups/InviteForm";
import PendingInvitations from "components/groups/PendingInvitations";
import UserAvatar from "components/layout/UserAvatar";
import ConfirmDialog from "components/ui/ConfirmDialog";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import RoleLabel, { ROLE_NAMES, ROLES } from "components/ui/RoleLabel";
import { GROUPS_KEY, groupKey, useGroup, useGroupInvitations, useMembers } from "hooks/groups/useGroups";
import useUser from "hooks/useUser";
import { api } from "lib/api";

export default function MembersPage() {
    const { groupId } = useParams();
    const router = useRouter();
    const { user } = useUser();
    const { data: group } = useGroup(groupId);
    const { data: members, error, isLoading, mutate: mutateMembers } = useMembers(groupId);
    const isAdmin = group?.role === "admin";
    const readOnly = Boolean(group?.archived_at);
    const { data: invitations, mutate: mutateInvitations } = useGroupInvitations(groupId, { enabled: isAdmin });

    const [actionError, setActionError] = useState(null);
    const [toRemove, setToRemove] = useState(null);
    const [leaving, setLeaving] = useState(false);

    async function refresh() {
        await Promise.all([mutateMembers(), globalMutate(groupKey(groupId))]);
    }

    async function changeRole(member, role) {
        if (member.role === role) return;
        setActionError(null);
        try {
            await api(`/api/v1/groups/${groupId}/members/${member.user.id}`, { method: "PATCH", body: { role } });
            await refresh();
        } catch (err) {
            setActionError(err);
        }
    }

    if (isLoading || !group) return <LoadingState label="Carregando membros…" />;

    return (
        <div className="flex flex-col gap-10">
            <section className="flex flex-col gap-4" aria-labelledby="membros-titulo">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 id="membros-titulo" className="text-xl">
                        Membros
                    </h2>
                    <Button leadingVisual={SignOutIcon} onClick={() => setLeaving(true)}>
                        Sair do grupo
                    </Button>
                </div>

                <FormError error={error || actionError} />

                <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                    {members?.map((member) => {
                        const isSelf = member.user.id === user?.id;
                        const canManage = isAdmin && !readOnly && !isSelf;
                        return (
                            <li key={member.user.id} className="flex items-center gap-3 px-4 py-3">
                                <UserAvatar user={member.user} />
                                <div className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate font-medium text-fg">
                                        {member.user.name}
                                        {isSelf && <span className="font-normal text-muted"> (você)</span>}
                                    </span>
                                    {member.user.username && <span className="truncate text-[13px] text-muted">@{member.user.username}</span>}
                                </div>
                                <RoleLabel role={member.role} className="shrink-0" />
                                {canManage && (
                                    <ActionMenu>
                                        <ActionMenu.Anchor>
                                            <IconButton
                                                icon={KebabHorizontalIcon}
                                                variant="invisible"
                                                aria-label={`Ações para ${member.user.name}`}
                                            />
                                        </ActionMenu.Anchor>
                                        <ActionMenu.Overlay width="medium">
                                            <ActionList>
                                                <ActionList.Group selectionVariant="single">
                                                    <ActionList.GroupHeading>Papel</ActionList.GroupHeading>
                                                    {[...ROLES].reverse().map((role) => (
                                                        <ActionList.Item
                                                            key={role}
                                                            selected={member.role === role}
                                                            onSelect={() => changeRole(member, role)}
                                                        >
                                                            {ROLE_NAMES[role]}
                                                        </ActionList.Item>
                                                    ))}
                                                </ActionList.Group>
                                                <ActionList.Divider />
                                                <ActionList.Item variant="danger" onSelect={() => setToRemove(member)}>
                                                    Remover do grupo
                                                </ActionList.Item>
                                            </ActionList>
                                        </ActionMenu.Overlay>
                                    </ActionMenu>
                                )}
                            </li>
                        );
                    })}
                </ul>
                <p className="text-[13px] text-muted">
                    Quem sai ou é removido perde o acesso ao grupo, mas o que escreveu continua aqui.
                    {isAdmin && " O grupo precisa ter sempre pelo menos um Administrador."}
                </p>
            </section>

            {isAdmin && (
                <section className="flex flex-col gap-6" aria-labelledby="convites-titulo">
                    <h2 id="convites-titulo" className="text-xl">
                        Convites
                    </h2>
                    {readOnly ? (
                        <p className="text-sm text-muted">Grupos arquivados não recebem convites novos.</p>
                    ) : (
                        <div className="card p-5 sm:p-6">
                            <InviteForm groupId={groupId} onInvited={() => mutateInvitations()} />
                        </div>
                    )}
                    <div className="flex flex-col gap-3">
                        <h3 className="text-base">Pendentes</h3>
                        <PendingInvitations groupId={groupId} invitations={invitations} onChange={() => mutateInvitations()} readOnly={readOnly} />
                    </div>
                </section>
            )}

            <ConfirmDialog
                open={Boolean(toRemove)}
                onClose={() => setToRemove(null)}
                title="Remover do grupo"
                description={
                    toRemove &&
                    `${toRemove.user.name} perde o acesso ao grupo e deixa de ser responsável pelas discussões daqui. O que escreveu continua.`
                }
                confirmLabel="Remover"
                onConfirm={async () => {
                    await api(`/api/v1/groups/${groupId}/members/${toRemove.user.id}`, { method: "DELETE" });
                    await refresh();
                }}
            />

            <ConfirmDialog
                open={leaving}
                onClose={() => setLeaving(false)}
                title="Sair do grupo"
                description={`Você perde o acesso a "${group.name}" e deixa de ser responsável pelas discussões daqui. Para voltar, alguém precisa te convidar de novo.`}
                confirmLabel="Sair do grupo"
                onConfirm={async () => {
                    await api(`/api/v1/groups/${groupId}/members/${user.id}`, { method: "DELETE" });
                    await globalMutate(GROUPS_KEY);
                    router.push("/grupos");
                }}
            />
        </div>
    );
}
