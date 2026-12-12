"use client";

import useSWR from "swr";
import { fetcher } from "lib/api";

// Membros e discussões do grupo para o auto-complete (@ e #) e para desenhar menções e referências.
export function useReferences(groupId, { numbers, q, enabled = true } = {}) {
    const params = new URLSearchParams();
    if (numbers !== undefined) params.set("numbers", numbers);
    else if (q) params.set("q", q);
    const query = params.toString();
    const key = enabled && groupId ? `/api/v1/groups/${groupId}/references${query ? `?${query}` : ""}` : null;
    return useSWR(key, fetcher, { keepPreviousData: true });
}

export function useTags(groupId) {
    return useSWR(groupId ? `/api/v1/groups/${groupId}/tags` : null, fetcher);
}
