"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, RelativeTime } from "@primer/react";
import { BellIcon, GearIcon } from "@primer/octicons-react";
import UserName from "components/discussions/UserName";
import DevicePanel from "components/notifications/DevicePanel";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import PageHeader from "components/ui/PageHeader";
import { useNotifications } from "hooks/notifications/useNotifications";
import { api } from "lib/api";

// Notificações do usuário (menções, atribuições e discussões novas). Abrir uma marca como lida.
// O que aconteceu, depois do nome de quem fez.
function describe(item) {
    if (item.type === "assigned") return "atribuiu você à discussão";
    if (item.type === "new_discussion") return "publicou uma discussão nova";
    return `mencionou você ${item.in_comment ? "em um comentário" : "na discussão"}`;
}

export default function NotificationsPage() {
    const { data, error, isLoading, mutate } = useNotifications();
    const [actionError, setActionError] = useState(null);

    async function run(request) {
        setActionError(null);
        try {
            await request();
            await mutate();
        } catch (requestError) {
            setActionError(requestError);
        }
    }

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Notificações"
                description="Menções, atribuições e discussões novas nos seus grupos."
                actions={
                    <div className="flex flex-wrap gap-2">
                        {data?.unread > 0 && (
                            <Button onClick={() => run(() => api("/api/v1/notifications", { method: "POST" }))}>Marcar todas como lidas</Button>
                        )}
                        <Button as={Link} href="/conta/notificacoes" leadingVisual={GearIcon}>
                            Preferências
                        </Button>
                    </div>
                }
            />

            <DevicePanel />

            {isLoading && <LoadingState label="Carregando notificações…" />}
            <FormError error={error || actionError} />

            {data?.notifications.length === 0 && (
                <EmptyState
                    icon={BellIcon}
                    title="Nenhuma notificação"
                    description="Quando mencionarem você, atribuírem uma discussão a você ou publicarem uma discussão nos seus grupos, aparece aqui."
                />
            )}

            {data?.notifications.length > 0 && (
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                    {data.notifications.map((item) => (
                        <li key={item.id} className={`relative flex gap-3 px-4 py-3.5 hover:bg-fg/3 ${item.read_at ? "" : "bg-accent/6"}`}>
                            <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${item.read_at ? "" : "bg-accent"}`} />
                            <div className="flex min-w-0 flex-col gap-1">
                                <p className="text-sm text-muted">
                                    <UserName user={item.actor} /> {describe(item)}
                                    {item.read_at ? "" : <span className="sr-only"> (não lida)</span>}
                                </p>
                                <Link
                                    href={`/grupos/${item.group.id}/discussoes/${item.discussion.id}#post-${item.post_id}`}
                                    onClick={() => {
                                        if (!item.read_at) run(() => api(`/api/v1/notifications/${item.id}`, { method: "PATCH" }));
                                    }}
                                    className="font-semibold break-words text-fg! after:absolute after:inset-0"
                                >
                                    {item.discussion.title} <span className="font-normal text-muted">#{item.discussion.number}</span>
                                </Link>
                                <p className="text-[13px] text-muted">
                                    {item.group.name} · <RelativeTime date={new Date(item.created_at)} lang="pt-BR" />
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
