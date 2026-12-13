"use client";

import { Button, Checkbox, Flash, FormControl } from "@primer/react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import useUser from "hooks/useUser";
import { api, fetcher } from "lib/api";

// Tela do OAuth: um aplicativo (IA) pede para usar a conta. Só a pessoa logada responde; sem sessão, o useUser manda
// para o login e volta para cá.
export default function AuthorizeApp({ authorizationId }) {
    const { user } = useUser();
    const path = `/api/v1/oauth/authorizations/${authorizationId}`;
    const { data: request, error } = useSWR(user ? path : null, fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
    const [allowWrite, setAllowWrite] = useState(true);
    const [busy, setBusy] = useState(null); // "approve" | "deny"
    const [actionError, setActionError] = useState(null);
    const [done, setDone] = useState(false);

    async function decide(approve) {
        setBusy(approve ? "approve" : "deny");
        setActionError(null);
        try {
            const result = await api(path, { method: "POST", body: { approve, allow_write: allowWrite } });
            setDone(true);
            window.location.assign(result.redirect_to);
        } catch (err) {
            setActionError(err);
            setBusy(null);
        }
    }

    if (error) {
        return (
            <AuthCard title="Não foi possível conectar">
                <FormError error={error} />
                <Link href="/grupos" className="text-sm font-semibold text-accent hover:underline">
                    Ir para os meus grupos
                </Link>
            </AuthCard>
        );
    }

    if (!user || !request) {
        return (
            <AuthCard>
                <LoadingState label="Carregando…" />
            </AuthCard>
        );
    }

    return (
        <AuthCard title="Conectar ao Pauta" description={`Você está em @${user.username}.`}>
            <div className="flex flex-col gap-3 text-[15px]">
                <p>
                    <strong className="break-words">{request.client_name}</strong> quer acessar o Pauta em seu nome.
                </p>
                <dl className="flex flex-col gap-1 text-sm text-muted">
                    {request.client_domain && (
                        <div>
                            <dt className="inline">Publicado por: </dt>
                            <dd className="inline font-semibold break-all text-fg">{request.client_domain}</dd>
                        </div>
                    )}
                    <div>
                        <dt className="inline">A resposta vai para: </dt>
                        <dd className="inline font-semibold break-all text-fg">{request.redirect_target}</dd>
                    </div>
                </dl>
                <p className="text-sm">
                    Ele poderá <strong>ler e buscar</strong> as discussões, os comentários e os membros de todos os seus grupos. Não poderá excluir
                    nada.
                </p>
            </div>

            {request.can_request_write && (
                <FormControl>
                    <Checkbox checked={allowWrite} onChange={(event) => setAllowWrite(event.target.checked)} />
                    <FormControl.Label>Também criar e comentar</FormControl.Label>
                    <FormControl.Caption>Criar discussões, comentar e editar o que for seu, com o seu nome.</FormControl.Caption>
                </FormControl>
            )}

            <Flash variant="warning">Autorize só se foi você quem começou esta conexão. O nome acima é informado pelo próprio aplicativo.</Flash>

            <FormError error={actionError} />

            {done ? (
                <p role="status" className="text-sm text-muted">
                    Pronto. Se o aplicativo não abrir sozinho, volte para ele. Esta aba pode ser fechada.
                </p>
            ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="primary" block loading={busy === "approve"} disabled={Boolean(busy)} onClick={() => decide(true)}>
                        Autorizar
                    </Button>
                    <Button block loading={busy === "deny"} disabled={Boolean(busy)} onClick={() => decide(false)}>
                        Recusar
                    </Button>
                </div>
            )}
        </AuthCard>
    );
}
