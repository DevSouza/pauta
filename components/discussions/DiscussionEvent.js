"use client";

import { RelativeTime } from "@primer/react";
import { IssueClosedIcon, IssueReopenedIcon } from "@primer/octicons-react";
import UserName from "components/discussions/UserName";

// Como cada tipo de evento do histórico aparece na linha do tempo. As cores seguem o StatusLabel: verde para
// aberta, neutro para fechada.
const EVENTS = {
    closed: { icon: IssueClosedIcon, text: "fechou esta discussão", tone: "bg-muted/12 text-muted ring-muted/25" },
    reopened: {
        icon: IssueReopenedIcon,
        text: "reabriu esta discussão",
        tone: "bg-emerald-600/12 text-emerald-700 ring-emerald-600/25 dark:bg-emerald-400/12 dark:text-emerald-400 dark:ring-emerald-400/25",
    },
};

// Uma linha do histórico na linha do tempo: "Fulano fechou esta discussão · há 2 horas".
export default function DiscussionEvent({ event }) {
    const config = EVENTS[event.type];
    if (!config) return null;
    const Icon = config.icon;

    return (
        <div className="flex items-center gap-3 px-1 text-[13px] text-muted">
            <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ring-1 ring-inset ${config.tone}`}>
                <Icon size={14} />
            </span>
            <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <UserName user={event.actor} />
                <span>{config.text}</span>
                <span aria-hidden="true">·</span>
                <RelativeTime date={new Date(event.created_at)} lang="pt-BR" />
            </p>
        </div>
    );
}
