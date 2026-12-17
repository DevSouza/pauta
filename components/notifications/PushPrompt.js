"use client";

import { BellIcon, XIcon } from "@primer/octicons-react";
import { Button, IconButton } from "@primer/react";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import FormError from "components/ui/FormError";
import { fetcher } from "lib/api";
import { PUSH_KEY, enablePush, readPushEnv, subscribePushEnv } from "lib/pwa";

// Convite para ativar o push, depois de entrar. O navegador só deixa pedir a permissão a partir de um clique (Safari e
// Firefox recusam sem clique; o Chrome bloqueia sites que pedem sozinhos), então o convite é do Pauta e o pedido do
// navegador vem no "Ativar".
//
// Aparece só quando a pessoa ainda não aceitou nem negou neste navegador. "Agora não" esconde por DISMISS_DAYS.
const DISMISS_KEY = "pauta:push-prompt-dismissed-at";
const DISMISS_DAYS = 7;

function readDismissed() {
    try {
        const at = Number(localStorage.getItem(DISMISS_KEY));
        return Number.isFinite(at) && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
    } catch {
        return false;
    }
}

export default function PushPrompt({ user }) {
    const pathname = usePathname();
    const { data } = useSWR(PUSH_KEY, fetcher);
    const env = useSyncExternalStore(subscribePushEnv, readPushEnv, () => null);
    const dismissedBefore = useSyncExternalStore(subscribePushEnv, readDismissed, () => true);
    const [closed, setClosed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const visible =
        !closed &&
        !dismissedBefore &&
        env?.supported &&
        env.permission === "default" &&
        !(env.ios && !env.standalone) &&
        Boolean(data?.public_key) &&
        // Em Notificações, o cartão "Neste aparelho" já oferece.
        pathname !== "/notificacoes";
    if (!visible) return null;

    function dismiss() {
        try {
            localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
            // Sem armazenamento: some só até recarregar.
        }
        setClosed(true);
    }

    async function enable() {
        setError(null);
        setBusy(true);
        try {
            await enablePush({ userId: user.id, publicKey: data.public_key });
            setClosed(true);
        } catch (enableError) {
            setError(enableError);
        } finally {
            setBusy(false);
        }
    }

    return (
        <section
            aria-label="Ativar notificações"
            className="card fixed inset-x-3 bottom-3 z-40 flex flex-col gap-3 p-4 shadow-lg sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-96"
        >
            <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
                    <BellIcon />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h2 className="text-[15px]">Quer ser avisado quando mencionarem ou atribuírem você?</h2>
                    <p className="text-sm text-muted">O aviso aparece neste aparelho, mesmo com o Pauta fechado.</p>
                </div>
                <IconButton icon={XIcon} variant="invisible" size="small" aria-label="Fechar" onClick={dismiss} />
            </div>
            <FormError error={error} />
            <div className="flex justify-end gap-2">
                <Button onClick={dismiss}>Agora não</Button>
                <Button variant="primary" loading={busy} onClick={enable}>
                    Ativar
                </Button>
            </div>
        </section>
    );
}
