"use client";

import useSWR from "swr";
import { fetcher } from "lib/api";

// Dados de grupos para as telas do app (frente 2B). O SWR deduplica: várias partes da página usando o mesmo hook
// fazem uma só requisição.

export const GROUPS_KEY = "/api/v1/groups";
export const TRASH_KEY = "/api/v1/trash";
export const MY_INVITATIONS_KEY = "/api/v1/invitations";

export function groupKey(groupId) {
    return groupId ? `/api/v1/groups/${groupId}` : null;
}

export function membersKey(groupId) {
    return groupId ? `/api/v1/groups/${groupId}/members` : null;
}

export function groupInvitationsKey(groupId) {
    return groupId ? `/api/v1/groups/${groupId}/invitations` : null;
}

// Grupos do usuário: [{ id, name, description, role, archived_at, members_count, open_discussions_count, ... }].
export function useGroups() {
    return useSWR(GROUPS_KEY, fetcher);
}

// Um grupo com o papel do usuário. 404 (ApiError com statusCode 404) quando não é membro ativo.
// Também usado pelo cabeçalho do grupo (app/(app)/grupos/[groupId]/layout.js) — outras frentes podem reaproveitar
// para saber o papel do usuário: `const { data: group } = useGroup(groupId); group?.role`.
export function useGroup(groupId) {
    return useSWR(groupKey(groupId), fetcher, { shouldRetryOnError: (error) => error?.statusCode >= 500 });
}

export function useMembers(groupId) {
    return useSWR(membersKey(groupId), fetcher);
}

// Convites pendentes do grupo (só Administradores; passe `enabled: false` para não buscar).
export function useGroupInvitations(groupId, { enabled = true } = {}) {
    return useSWR(enabled ? groupInvitationsKey(groupId) : null, fetcher);
}

export function useTrash() {
    return useSWR(TRASH_KEY, fetcher);
}

export function useMyInvitations() {
    return useSWR(MY_INVITATIONS_KEY, fetcher);
}
