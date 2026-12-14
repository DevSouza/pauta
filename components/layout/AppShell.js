"use client";

import { Button } from "@primer/react";
import { useEffect } from "react";
import AppHeader from "components/layout/AppHeader";
import PushPrompt from "components/notifications/PushPrompt";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import useUser from "hooks/useUser";
import { syncPush } from "lib/pwa";

/**
 * Casca das páginas autenticadas. Só renderiza a página depois de confirmar a sessão (GET /api/v1/user); sem sessão,
 * o `useUser` manda para `/entrar?next=…`. Falha de rede/servidor mostra o erro com "Tentar de novo".
 */
export default function AppShell({ children }) {
    const { user, isLoading, isUnauthorized, error, mutate, logout } = useUser();

    // Push ativado neste aparelho: regrava a assinatura na sessão atual (ver lib/pwa.js).
    const userId = user?.id;
    useEffect(() => {
        if (userId) syncPush(userId).catch(() => {});
    }, [userId]);

    let content;
    if (error) {
        content = (
            <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
                <FormError error={error} className="w-full text-left" />
                <Button onClick={() => mutate()}>Tentar de novo</Button>
            </div>
        );
    } else if (isLoading || isUnauthorized || !user) {
        content = <LoadingState label={isUnauthorized ? "Redirecionando para o login…" : "Carregando…"} />;
    } else {
        content = children;
    }

    return (
        <div className="flex min-h-dvh flex-col">
            <AppHeader user={user} onLogout={logout} />
            <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:py-10">
                {content}
            </main>
            {user && <PushPrompt user={user} />}
        </div>
    );
}
