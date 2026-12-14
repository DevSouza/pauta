"use client";

import { BellIcon, BellSlashIcon, DesktopDownloadIcon } from "@primer/octicons-react";
import { Button } from "@primer/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import FormError from "components/ui/FormError";
import useUser from "hooks/useUser";
import { fetcher } from "lib/api";
import {
    PUSH_KEY,
    canPromptInstall,
    disablePush,
    enablePush,
    getBrowserSubscription,
    isIos,
    isPushSupported,
    isStandalone,
    promptInstall,
    subscribeInstallPrompt,
} from "lib/pwa";

// Ambiente do navegador (suporte a push, iOS, app instalado, permissão). Mesmo objeto enquanto nada muda, para o
// useSyncExternalStore; no servidor, null.
let envCache = null;
function readEnv() {
    const supported = isPushSupported();
    const next = { supported, ios: isIos(), standalone: isStandalone(), permission: supported ? Notification.permission : "default" };
    if (!envCache || Object.keys(next).some((key) => next[key] !== envCache[key])) envCache = next;
    return envCache;
}
const noopSubscribe = () => () => {};

// "Neste aparelho": instalar o Pauta como app e ativar as notificações push de menção.
export default function DevicePanel() {
    const { user } = useUser();
    const { data } = useSWR(PUSH_KEY, fetcher);
    const canInstall = useSyncExternalStore(subscribeInstallPrompt, canPromptInstall, () => false);
    const [permission, setPermission] = useState(null);
    const browserEnv = useSyncExternalStore(noopSubscribe, readEnv, () => null);
    const env = browserEnv && { ...browserEnv, permission: permission ?? browserEnv.permission };
    const [enabled, setEnabled] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    // Só no navegador: suporte, permissão e se este aparelho já está assinado.
    useEffect(() => {
        if (isPushSupported() && Notification.permission === "granted") {
            getBrowserSubscription()
                .then((subscription) => setEnabled(Boolean(subscription)))
                .catch(() => {});
        }
    }, []);

    if (!env || !data || !user) return null;

    const pushOff = !data.public_key;
    const iosNeedsInstall = env.ios && !env.standalone;
    // Nada a oferecer: sem push no servidor, já instalado e sem convite de instalação.
    if (pushOff && !canInstall && !iosNeedsInstall) return null;

    async function run(action) {
        setError(null);
        setBusy(true);
        try {
            await action();
        } catch (actionError) {
            setError(actionError);
        } finally {
            setBusy(false);
        }
    }

    const toggle = () =>
        run(async () => {
            if (enabled) {
                await disablePush();
                setEnabled(false);
                return;
            }
            const permission = await enablePush({ userId: user.id, publicKey: data.public_key });
            setPermission(permission);
            setEnabled(permission === "granted");
        });

    let pushStatus = null;
    if (!pushOff) {
        if (iosNeedsInstall) {
            pushStatus =
                "No iPhone e no iPad, as notificações só chegam pelo app: toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra o Pauta por lá para ativar.";
        } else if (!env.supported) {
            pushStatus = "Este navegador não recebe notificações push.";
        } else if (env.permission === "denied") {
            pushStatus = "As notificações do Pauta estão bloqueadas neste navegador. Libere nas permissões do site e recarregue a página.";
        }
    }
    const showToggle = !pushOff && env.supported && !iosNeedsInstall && env.permission !== "denied";

    return (
        <section className="card flex flex-col gap-4 p-5">
            <header className="flex flex-col gap-1">
                <h2 className="text-base">Neste aparelho</h2>
                <p className="text-sm text-muted">
                    {pushOff
                        ? "Instale o Pauta para abrir direto, como um app."
                        : "Instale o Pauta e receba um aviso quando alguém mencionar você, mesmo com o app fechado."}
                </p>
            </header>

            {pushStatus && <p className="text-sm text-muted">{pushStatus}</p>}
            <FormError error={error} />

            {(showToggle || canInstall) && (
                <div className="flex flex-wrap gap-2">
                    {showToggle && (
                        <Button
                            variant={enabled ? "default" : "primary"}
                            leadingVisual={enabled ? BellSlashIcon : BellIcon}
                            loading={busy}
                            onClick={toggle}
                        >
                            {enabled ? "Desativar notificações" : "Ativar notificações"}
                        </Button>
                    )}
                    {canInstall && (
                        <Button leadingVisual={DesktopDownloadIcon} onClick={() => run(promptInstall)}>
                            Instalar o Pauta
                        </Button>
                    )}
                </div>
            )}
            {enabled && <p className="text-[13px] text-muted">Você recebe aqui um aviso a cada menção nova.</p>}
        </section>
    );
}
