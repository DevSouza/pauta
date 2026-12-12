"use client";

import useSWR from "swr";
import { fetcher } from "lib/api";

// Dados das telas de discussões (SWR). As chaves são as próprias URLs da API, então `mutate(url)` revalida.

export function discussionsListKey(groupId, filters = {}) {
    if (!groupId) return null;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
    }
    const query = params.toString();
    return `/api/v1/groups/${groupId}/discussions${query ? `?${query}` : ""}`;
}

// { group, viewer_role, permissions: { can_create }, discussions, pagination }
export function useDiscussionList(groupId, filters) {
    return useSWR(discussionsListKey(groupId, filters), fetcher, { keepPreviousData: true });
}

export function discussionKey(discussionId) {
    return discussionId ? `/api/v1/discussions/${discussionId}` : null;
}

export function useDiscussion(discussionId) {
    return useSWR(discussionKey(discussionId), fetcher);
}

export function commentsKey(discussionId) {
    return discussionId ? `/api/v1/discussions/${discussionId}/comments` : null;
}

export function useComments(discussionId) {
    return useSWR(commentsKey(discussionId), fetcher);
}

// Membros que podem ser atribuídos a discussões: [{ user, role }].
export function useAssignees(groupId, { enabled = true } = {}) {
    return useSWR(enabled && groupId ? `/api/v1/groups/${groupId}/discussions/assignees` : null, fetcher);
}
