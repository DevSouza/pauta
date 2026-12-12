"use client";

import Link from "next/link";
import { RelativeTime } from "@primer/react";
import { CommentIcon } from "@primer/octicons-react";
import StatusLabel from "components/ui/StatusLabel";
import UserName from "components/discussions/UserName";
import { AssigneeAvatars } from "components/discussions/AssigneeMenu";

// Uma linha da lista de discussões do grupo (resumo da API: sem o conteúdo).
export default function DiscussionListItem({ groupId, discussion }) {
    const href = `/grupos/${groupId}/discussoes/${discussion.id}`;

    return (
        <li className="relative flex flex-col gap-2 px-4 py-3.5 transition hover:bg-fg/3 sm:flex-row sm:items-start sm:gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex min-w-0 items-start gap-2">
                    <StatusLabel status={discussion.status} size="small" className="mt-0.5" />
                    <Link href={href} className="min-w-0 font-semibold break-words text-fg after:absolute after:inset-0 hover:text-accent">
                        {discussion.title}
                    </Link>
                </div>
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted">
                    <span className="font-mono">#{discussion.number}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                        por <UserName user={discussion.author} />
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                        atualizada <RelativeTime date={new Date(discussion.updated_at)} lang="pt-BR" />
                    </span>
                </p>
            </div>

            <div className="flex shrink-0 items-center gap-4 text-[13px] text-muted sm:justify-end">
                <span className="inline-flex min-w-0 items-center gap-1">
                    <span aria-hidden="true" className="hidden sm:inline">
                        Atribuídos:
                    </span>
                    <AssigneeAvatars assignees={discussion.assignees} />
                </span>
                <span className="inline-flex items-center gap-1" title={`${discussion.comments_count} comentários`}>
                    <CommentIcon size={14} />
                    <span className="tabular">{discussion.comments_count}</span>
                    <span className="sr-only">comentários</span>
                </span>
            </div>
        </li>
    );
}
