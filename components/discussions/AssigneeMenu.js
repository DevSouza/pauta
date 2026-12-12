"use client";

import { ActionList, ActionMenu, Select, Spinner } from "@primer/react";
import { PersonIcon } from "@primer/octicons-react";
import RoleLabel from "components/ui/RoleLabel";
import { userLabel } from "components/discussions/UserName";
import { useAssignees } from "hooks/discussions/useDiscussions";

// Escolha do responsável. Só lista quem pode ser responsável (membros ativos, Comentarista ou acima), vindo de
// GET /api/v1/groups/[groupId]/discussions/assignees.

// Menu para a página da discussão: escolhe na hora (onSelect(userId | null)).
export function AssigneeMenu({ groupId, currentAssignee, onSelect, disabled = false, loading = false }) {
    const { data: candidates, isLoading, error } = useAssignees(groupId, { enabled: !disabled });

    return (
        <ActionMenu>
            <ActionMenu.Button size="small" leadingVisual={PersonIcon} disabled={disabled || loading}>
                {loading ? "Salvando…" : currentAssignee ? "Trocar responsável" : "Definir responsável"}
            </ActionMenu.Button>
            <ActionMenu.Overlay width="medium">
                <ActionList selectionVariant="single" role="menu" aria-label="Responsável pela discussão">
                    {isLoading && (
                        <ActionList.Item disabled>
                            <ActionList.LeadingVisual>
                                <Spinner size="small" />
                            </ActionList.LeadingVisual>
                            Carregando membros…
                        </ActionList.Item>
                    )}
                    {error && <ActionList.Item disabled>Não foi possível carregar os membros.</ActionList.Item>}
                    {candidates?.map(({ user, role }) => (
                        <ActionList.Item
                            key={user.id}
                            role="menuitemradio"
                            selected={currentAssignee?.id === user.id}
                            aria-checked={currentAssignee?.id === user.id}
                            onSelect={() => onSelect(user.id)}
                        >
                            {userLabel(user)}
                            {user.username && <ActionList.Description>@{user.username}</ActionList.Description>}
                            <ActionList.TrailingVisual>
                                <RoleLabel role={role} />
                            </ActionList.TrailingVisual>
                        </ActionList.Item>
                    ))}
                    {currentAssignee && (
                        <>
                            <ActionList.Divider />
                            <ActionList.Item variant="danger" onSelect={() => onSelect(null)}>
                                Remover responsável
                            </ActionList.Item>
                        </>
                    )}
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}

// Campo de formulário (nova discussão): `value` = id ou "" (sem responsável).
export function AssigneeSelect({ groupId, value, onChange, id, disabled = false }) {
    const { data: candidates, isLoading, error } = useAssignees(groupId);

    return (
        <div className="flex flex-col gap-1">
            <Select id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled || isLoading} block>
                <Select.Option value="">Sem responsável por enquanto</Select.Option>
                {candidates?.map(({ user }) => (
                    <Select.Option key={user.id} value={user.id}>
                        {userLabel(user)}
                        {user.username ? ` (@${user.username})` : ""}
                    </Select.Option>
                ))}
            </Select>
            {error && <span className="text-[13px] text-muted">Não foi possível carregar os membros. Você pode definir o responsável depois.</span>}
        </div>
    );
}
