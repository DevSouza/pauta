"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import useSWR from "swr";
import { api, fetcher } from "lib/api";
import { forgetPushOnLogout } from "lib/pwa";

export const USER_KEY = "/api/v1/user";

// Monta a URL de login preservando a página atual em `?next=`, para voltar a ela depois de entrar.
export function buildLoginUrl(pathname) {
    const current = typeof window !== "undefined" ? `${pathname}${window.location.search}` : pathname;
    return `/entrar?next=${encodeURIComponent(current || "/grupos")}`;
}

/**
 * Usuário logado (GET /api/v1/user): `{ id, username, name, email, email_verified_at, created_at }`.
 *
 * Sem sessão (401), redireciona para `/entrar?next=<rota atual>` — desligue com `{ redirectOnUnauthorized: false }`
 * em telas públicas que só querem saber se há alguém logado. O SWR deduplica a requisição: chamar o hook em várias
 * partes da página faz uma só chamada.
 */
export default function useUser({ redirectOnUnauthorized = true } = {}) {
    const router = useRouter();
    const pathname = usePathname();
    const { data, error, isLoading, mutate } = useSWR(USER_KEY, fetcher, {
        shouldRetryOnError: (err) => err?.statusCode !== 401,
        revalidateOnFocus: true,
    });

    const isUnauthorized = error?.statusCode === 401;

    useEffect(() => {
        if (isUnauthorized && redirectOnUnauthorized) {
            router.replace(buildLoginUrl(pathname));
        }
    }, [isUnauthorized, redirectOnUnauthorized, router, pathname]);

    const logout = useCallback(async () => {
        await forgetPushOnLogout().catch(() => {});
        try {
            await api("/api/v1/sessions", { method: "DELETE" });
        } catch {
            // Sessão já expirada ou servidor fora do ar: o usuário quer sair de qualquer jeito.
        }
        await mutate(undefined, { revalidate: false });
        router.replace("/entrar");
        router.refresh();
    }, [mutate, router]);

    return {
        user: data ?? null,
        isLoading,
        isUnauthorized,
        error: isUnauthorized ? null : error,
        mutate,
        logout,
    };
}
