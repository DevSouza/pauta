"use client";

import { CopyIcon, PlugIcon } from "@primer/octicons-react";
import { Button, Label, RelativeTime, TextInput } from "@primer/react";
import { useState } from "react";
import useSWR from "swr";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { api, fetcher } from "lib/api";
import Section from "./Section";

const GRANTS_KEY = "/api/v1/oauth/grants";

// Conector MCP: a URL para colar na IA e os aplicativos que já têm acesso.
export default function ConnectionsList() {
    const { data, error, isLoading, mutate } = useSWR(GRANTS_KEY, fetcher);
    const [busyId, setBusyId] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [copied, setCopied] = useState(false);

    async function revoke(id) {
        setActionError(null);
        setBusyId(id);
        try {
            await api(`${GRANTS_KEY}/${id}`, { method: "DELETE" });
        } catch (err) {
            setActionError(err);
        } finally {
            setBusyId(null);
            mutate();
        }
    }

    async function copy() {
        await navigator.clipboard.writeText(data.mcp_url);
        setCopied(true);
    }

    return (
        <div className="flex flex-col gap-6">
            <Section
                title="Conectar uma IA"
                description="Use sua IA para ler, buscar, escrever e comentar discussões. Funciona em aplicativos com suporte a MCP."
            >
                {data && (
                    <>
                        <div className="flex gap-2">
                            <TextInput block readOnly aria-label="URL do conector" value={data.mcp_url} onFocus={(e) => e.target.select()} />
                            <Button leadingVisual={CopyIcon} onClick={copy}>
                                {copied ? "Copiado" : "Copiar"}
                            </Button>
                        </div>
                        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-muted">
                            <li>No Claude (claude.ai): em Configurações, Conectores, adicione um conector personalizado com essa URL.</li>
                            <li className="break-all">
                                No Claude Code: <code>claude mcp add --transport http pauta {data.mcp_url}</code>
                            </li>
                            <li>Em outros aplicativos: adicione um servidor MCP remoto (HTTP) com essa URL.</li>
                        </ul>
                        <p className="text-sm text-muted">
                            O aplicativo abre o Pauta para você autorizar. O que ele ler é enviado ao serviço de IA que você escolheu.
                        </p>
                    </>
                )}
            </Section>

            <Section title="Aplicativos conectados" description="Desconecte os que você não usa ou não reconhece.">
                {isLoading && <LoadingState label="Carregando conexões…" />}
                <FormError error={error || actionError} />

                {data?.grants.length === 0 && <EmptyState icon={PlugIcon} title="Nenhum aplicativo conectado." />}
                {data?.grants.length > 0 && (
                    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
                        {data.grants.map((grant) => (
                            <li key={grant.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 flex-col gap-0.5">
                                    <span className="flex flex-wrap items-center gap-2 font-medium break-words">
                                        {grant.client_name}
                                        <Label variant={grant.can_write ? "attention" : "secondary"}>
                                            {grant.can_write ? "Ler e escrever" : "Só leitura"}
                                        </Label>
                                    </span>
                                    <span className="text-sm text-muted">
                                        {grant.client_domain ? `${grant.client_domain} · ` : ""}
                                        Conectado <RelativeTime date={new Date(grant.created_at)} lang="pt-BR" /> · Último uso{" "}
                                        <RelativeTime date={new Date(grant.last_used_at)} lang="pt-BR" />
                                    </span>
                                </div>
                                <Button
                                    size="small"
                                    variant="danger"
                                    loading={busyId === grant.id}
                                    disabled={Boolean(busyId)}
                                    onClick={() => revoke(grant.id)}
                                >
                                    Desconectar
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </Section>
        </div>
    );
}
