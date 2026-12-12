"use client";

import { DesktopDownloadIcon, DeviceMobileIcon } from "@primer/octicons-react";
import { Button, Label, RelativeTime } from "@primer/react";
import { useState } from "react";
import useSWR from "swr";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { api, fetcher } from "lib/api";
import Section from "./Section";

const SESSIONS_KEY = "/api/v1/sessions";

// "Chrome no Windows", "Safari no iPhone"... a partir do user-agent. Só para a pessoa reconhecer o aparelho.
export function describeUserAgent(userAgent) {
    const ua = userAgent || "";
    const browser = /Edg\//.test(ua)
        ? "Edge"
        : /OPR\//.test(ua)
          ? "Opera"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : /Chrome\//.test(ua)
              ? "Chrome"
              : /Safari\//.test(ua)
                ? "Safari"
                : null;
    const system = /iPhone/.test(ua)
        ? "iPhone"
        : /iPad/.test(ua)
          ? "iPad"
          : /Android/.test(ua)
            ? "Android"
            : /Windows/.test(ua)
              ? "Windows"
              : /Mac OS X|Macintosh/.test(ua)
                ? "macOS"
                : /Linux/.test(ua)
                  ? "Linux"
                  : null;
    const mobile = /iPhone|Android|Mobile/.test(ua);

    let label = "Navegador desconhecido";
    if (browser && system) label = `${browser} no ${system}`;
    else if (browser || system) label = browser || system;
    return { label, mobile };
}

export default function SessionsList() {
    const { data: sessions, error, isLoading, mutate } = useSWR(SESSIONS_KEY, fetcher);
    const [busyId, setBusyId] = useState(null);
    const [actionError, setActionError] = useState(null);

    const others = sessions?.filter((item) => !item.current) ?? [];

    async function revoke(ids) {
        setActionError(null);
        setBusyId(ids.length > 1 ? "all" : ids[0]);
        try {
            for (const id of ids) {
                await api(`/api/v1/sessions/${id}`, { method: "DELETE" });
            }
        } catch (err) {
            setActionError(err);
        } finally {
            setBusyId(null);
            mutate();
        }
    }

    return (
        <Section title="Sessões ativas" description="Aparelhos onde sua conta está aberta. Encerre os que você não reconhece.">
            {isLoading && <LoadingState label="Carregando sessões…" />}
            <FormError error={error || actionError} />

            {sessions && (
                <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
                    {sessions.map((item) => {
                        const device = describeUserAgent(item.user_agent);
                        const Icon = device.mobile ? DeviceMobileIcon : DesktopDownloadIcon;
                        return (
                            <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-start gap-3">
                                    <span className="mt-0.5 text-muted">
                                        <Icon size={20} />
                                    </span>
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                        <span className="flex flex-wrap items-center gap-2 font-medium">
                                            {device.label}
                                            {item.current && <Label variant="success">Esta sessão</Label>}
                                        </span>
                                        <span className="text-sm text-muted">
                                            {item.ip && item.ip !== "unknown" ? `IP ${item.ip} · ` : ""}
                                            Último uso <RelativeTime date={new Date(item.last_used_at)} lang="pt-BR" />
                                        </span>
                                    </div>
                                </div>
                                {!item.current && (
                                    <Button
                                        size="small"
                                        variant="danger"
                                        loading={busyId === item.id}
                                        disabled={Boolean(busyId)}
                                        onClick={() => revoke([item.id])}
                                    >
                                        Encerrar
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {others.length > 1 && (
                <div>
                    <Button
                        variant="danger"
                        loading={busyId === "all"}
                        disabled={Boolean(busyId)}
                        onClick={() => revoke(others.map((item) => item.id))}
                    >
                        Encerrar todas as outras
                    </Button>
                </div>
            )}
        </Section>
    );
}
