"use client";

import { useState } from "react";
import { ActionList, ActionMenu, IconButton, RelativeTime } from "@primer/react";
import { KebabHorizontalIcon, TriangleDownIcon } from "@primer/octicons-react";
import UserName from "components/discussions/UserName";
import RevisionHistory from "components/discussions/RevisionHistory";

/**
 * Cabeçalho de um post (a discussão ou um comentário): avatar e nome do autor, há quanto tempo, "editado" e o menu
 * "…" com as ações permitidas. O mesmo visual nos dois, para a discussão parecer o primeiro post da conversa.
 *
 * Props:
 * - `postId`: id do post (discussão ou comentário), para abrir o histórico de versões.
 * - `author`, `createdAt`: quem escreveu e quando.
 * - `edited`, `editedAt`: com `edited`, mostra "· editado ▾", que abre o histórico de versões (como no GitHub).
 * - `extra`: conteúdo depois do tempo (ex.: "em resposta a Fulano").
 * - `actions`: [{ label, onSelect, danger? }]; sem ações, o menu não aparece.
 * - `actionsLabel`: nome acessível do botão do menu.
 */
export default function PostHeader({ postId, author, createdAt, edited = false, editedAt, extra, actions = [], actionsLabel = "Ações" }) {
    const [historyOpen, setHistoryOpen] = useState(false);

    return (
        <header className="flex items-center justify-between gap-2 rounded-t-[11px] border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <UserName user={author} withAvatar />
                <span>
                    <RelativeTime date={new Date(createdAt)} lang="pt-BR" />
                </span>
                {edited && postId && (
                    <button
                        type="button"
                        onClick={() => setHistoryOpen(true)}
                        title={editedAt ? `Última edição em ${new Date(editedAt).toLocaleString("pt-BR")}` : undefined}
                        className="inline-flex cursor-pointer items-center gap-0.5 rounded px-1 transition hover:bg-fg/6 hover:text-fg"
                        aria-haspopup="dialog"
                    >
                        · editado
                        <TriangleDownIcon size={14} />
                        <span className="sr-only">(ver histórico de edições)</span>
                    </button>
                )}
                {extra}
            </span>

            {actions.length > 0 && (
                <span className="print:hidden">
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
                </span>
            )}

            <RevisionHistory postId={postId} open={historyOpen} onClose={() => setHistoryOpen(false)} />
        </header>
    );
}
