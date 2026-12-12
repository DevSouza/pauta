"use client";

import useSWR from "swr";
import { fetcher } from "lib/api";

export const NOTIFICATIONS_KEY = "/api/v1/notifications";

// { unread, notifications }. Sem tempo real: confere a cada minuto e ao voltar para a aba.
export function useNotifications() {
    return useSWR(NOTIFICATIONS_KEY, fetcher, { refreshInterval: 60_000 });
}
