"use client";

import { ActionList, ActionMenu, IconButton, Spinner, Tooltip } from "@primer/react";
import { GearIcon } from "@primer/octicons-react";
import RoleLabel from "components/ui/RoleLabel";
import UserAvatar from "components/layout/UserAvatar";
import UserName, { userLabel } from "components/discussions/UserName";
import useDeferredSelection from "hooks/discussions/useDeferredSelection";
import { useAssignees } from "hooks/discussions/useDiscussions";

// Atribuição de pessoas a uma discussão (várias por discussão). Só lista quem pode ser atribuído (membros ativos,
// Comentarista ou acima), vindo de GET /api/v1/groups/[groupId]/discussions/assignees.

// Mesmo limite da API (models/discussion.js, MAX_ASSIGNEES).
export const MAX_ASSIGNEES = 10;

/**
 * Menu de seleção múltipla. Cada clique marca ou desmarca a pessoa; ao fechar, se algo mudou, chama `onChange(ids)`
 * com a lista nova completa.
 *
 * Props: `groupId`, `selectedIds` (array de ids), `onChange(ids)`, `disabled`, `loading`.
 */
export function AssigneeMenu({ groupId, selectedIds = [], onChange, disabled = false, loading = false }) {
    const { data: candidates, isLoading, error } = useAssignees(groupId, { enabled: !disabled });
    const selection = useDeferredSelection({ selectedIds, onChange, loading });
    const selected = new Set(selection.ids);
    const full = selected.size >= MAX_ASSIGNEES;

    function toggle(userId) {
        if (selected.has(userId)) selection.setIds(selection.ids.filter((id) => id !== userId));
        else if (!full) selection.setIds([...selection.ids, userId]);
    }

    return (
        <ActionMenu open={selection.open} onOpenChange={selection.onOpenChange}>
            <ActionMenu.Anchor>
                {/* O aria-label vira a dica (tooltip) do IconButton. */}
                <IconButton icon={GearIcon} variant="invisible" size="small" aria-label="Atribuir pessoas" disabled={disabled} loading={loading} />
            </ActionMenu.Anchor>
            <ActionMenu.Overlay width="medium">
                <ActionList selectionVariant="multiple" role="menu" aria-label="Pessoas atribuídas à discussão">
                    <ActionList.Group>
                        <ActionList.GroupHeading>
                            Atribuir até {MAX_ASSIGNEES} pessoas{selected.size > 0 ? ` (${selected.size} selecionadas)` : ""}
                        </ActionList.GroupHeading>
                        {isLoading && (
                            <ActionList.Item disabled>
                                <ActionList.LeadingVisual>
                                    <Spinner size="small" />
                                </ActionList.LeadingVisual>
                                Carregando membros…
                            </ActionList.Item>
                        )}
                        {error && <ActionList.Item disabled>Não foi possível carregar os membros.</ActionList.Item>}
                        {candidates?.map(({ user, role }) => {
                            const isSelected = selected.has(user.id);
                            return (
                                <ActionList.Item
                                    key={user.id}
                                    role="menuitemcheckbox"
                                    selected={isSelected}
                                    aria-checked={isSelected}
                                    disabled={!isSelected && full}
                                    onSelect={(event) => {
                                        // Mantém o menu aberto para marcar várias pessoas seguidas.
                                        event.preventDefault();
                                        toggle(user.id);
                                    }}
                                >
                                    <ActionList.LeadingVisual>
                                        <UserAvatar user={user} size="sm" />
                                    </ActionList.LeadingVisual>
                                    {/* Nome numa linha e @username embaixo: lado a lado com o papel, o nome quebrava. */}
                                    <span className="block truncate font-medium" title={userLabel(user)}>
                                        {userLabel(user)}
                                    </span>
                                    {user.username && <ActionList.Description variant="block">@{user.username}</ActionList.Description>}
                                    <ActionList.TrailingVisual>
                                        <RoleLabel role={role} />
                                    </ActionList.TrailingVisual>
                                </ActionList.Item>
                            );
                        })}
                    </ActionList.Group>
                    {selected.size > 0 && (
                        <>
                            <ActionList.Divider />
                            <ActionList.Item
                                variant="danger"
                                onSelect={(event) => {
                                    event.preventDefault();
                                    selection.setIds([]);
                                }}
                            >
                                Remover todas as atribuições
                            </ActionList.Item>
                        </>
                    )}
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}

/**
 * Lista de quem está atribuído, com nome e avatar. Sem ninguém, mostra `emptyText`.
 */
export function AssigneeList({ assignees = [], emptyText = "Ninguém atribuído" }) {
    if (assignees.length === 0) return <span className="text-muted italic">{emptyText}</span>;
    return (
        <ul className="flex flex-col gap-1.5">
            {assignees.map((assignee) => (
                <li key={assignee.id}>
                    <UserName user={assignee} withAvatar showUsername />
                </li>
            ))}
        </ul>
    );
}

/**
 * Avatares empilhados para a lista de discussões (até 3, depois "+N"). O nome de todos fica no title e para leitores
 * de tela.
 */
export function AssigneeAvatars({ assignees = [] }) {
    if (assignees.length === 0) return <span className="italic">sem atribuição</span>;

    const names = assignees.map(userLabel).join(", ");
    const visible = assignees.slice(0, 3);
    const hidden = assignees.length - visible.length;

    return (
        <Tooltip text={names} direction="n">
            {/* relative z-10: o link do título cobre a linha inteira; sem isso o mouse não chega à dica. */}
            <button type="button" className="relative z-10 inline-flex cursor-default items-center rounded-full">
                <span className="sr-only">Atribuída a {names}</span>
                <span aria-hidden="true" className="flex -space-x-1.5">
                    {visible.map((assignee) => (
                        <UserAvatar key={assignee.id} user={assignee} size="sm" className="outline-2 outline-surface" />
                    ))}
                </span>
                {hidden > 0 && (
                    <span aria-hidden="true" className="ml-1 text-xs tabular">
                        +{hidden}
                    </span>
                )}
            </button>
        </Tooltip>
    );
}
