"use client";

import { ActionList, ActionMenu, IconButton, RelativeTime } from "@primer/react";
import { KebabHorizontalIcon } from "@primer/octicons-react";
import UserName from "components/discussions/UserName";

/**
 * Cabeçalho de um post (a discussão ou um comentário): avatar e nome do autor, há quanto tempo, "editado" e o menu
 * "…" com as ações permitidas. O mesmo visual nos dois, para a discussão parecer o primeiro post da conversa.
 *
 * Props:
 * - `author`, `createdAt`: quem escreveu e quando.
 * - `edited`, `updatedAt`: mostra "· editado" (com a data no title).
 * - `extra`: conteúdo depois do tempo (ex.: "em resposta a Fulano").
 * - `actions`: [{ label, onSelect, danger? }]; sem ações, o menu não aparece.
 * - `actionsLabel`: nome acessível do botão do menu.
 */
export default function PostHeader({ author, createdAt, edited = false, updatedAt, extra, actions = [], actionsLabel = "Ações" }) {
    return (
        <header className="flex items-center justify-between gap-2 border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <UserName user={author} withAvatar />
                <span>
                    <RelativeTime date={new Date(createdAt)} lang="pt-BR" />
                </span>
                {edited && updatedAt && <span title={new Date(updatedAt).toLocaleString("pt-BR")}>· editado</span>}
                {extra}
            </span>

            {actions.length > 0 && (
                <ActionMenu>
                    <ActionMenu.Anchor>
                        <IconButton icon={KebabHorizontalIcon} variant="invisible" size="small" aria-label={actionsLabel} />
                    </ActionMenu.Anchor>
                    <ActionMenu.Overlay>
                        <ActionList>
                            {actions.map((action) => (
                                <ActionList.Item key={action.label} variant={action.danger ? "danger" : undefined} onSelect={action.onSelect}>
                                    {action.label}
                                </ActionList.Item>
                            ))}
                        </ActionList>
                    </ActionMenu.Overlay>
                </ActionMenu>
            )}
        </header>
    );
}
