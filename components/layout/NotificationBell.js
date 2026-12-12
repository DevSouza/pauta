"use client";

import Link from "next/link";
import { BellIcon } from "@primer/octicons-react";
import { useNotifications } from "hooks/notifications/useNotifications";

// Sino do cabeçalho com o número de notificações não lidas.
export default function NotificationBell() {
    const { data } = useNotifications();
    const unread = data?.unread ?? 0;
    const label = unread === 0 ? "Notificações" : `Notificações: ${unread} não ${unread === 1 ? "lida" : "lidas"}`;

    return (
        <Link
            href="/notificacoes"
            aria-label={label}
            title={label}
            className="relative grid size-8 place-items-center rounded-md text-muted! no-underline! transition hover:bg-surface-2"
        >
            <BellIcon />
            {unread > 0 && (
                <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] leading-none font-semibold text-white"
                >
                    {unread > 9 ? "9+" : unread}
                </span>
            )}
        </Link>
    );
}
