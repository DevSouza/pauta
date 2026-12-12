"use client";

import { Button } from "@primer/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { api } from "lib/api";
import { withNext } from "lib/safeNext";

// Uma requisição por token, mesmo com o efeito rodando duas vezes (StrictMode em desenvolvimento): o link é de uso
// único, e uma segunda chamada responderia "link inválido".
const confirmations = new Map();

function confirmOnce(token) {
    if (!confirmations.has(token)) {
        confirmations.set(token, api(`/api/v1/email-verifications/${encodeURIComponent(token)}`, { method: "PATCH" }));
    }
    return confirmations.get(token);
}

export default function ConfirmEmail({ token, next }) {
    const [state, setState] = useState({ status: "loading" });

    useEffect(() => {
        let active = true;
        confirmOnce(token).then(
            (result) => active && setState({ status: "done", result }),
            (error) => active && setState({ status: "error", error }),
        );
        return () => {
            active = false;
        };
    }, [token]);

    if (state.status === "loading") {
        return (
            <AuthCard title="Confirmando seu e-mail">
                <LoadingState label="Confirmando…" />
            </AuthCard>
        );
    }

    if (state.status === "error") {
        return (
            <AuthCard
                title="Não foi possível confirmar"
                footer={
                    <>
                        Já confirmou? <Link href={withNext("/entrar", next)}>Entrar</Link>
                    </>
                }
            >
                <FormError error={state.error} />
                <p className="text-sm text-muted">
                    Se o link expirou, tente entrar: a tela de login oferece um novo link quando o e-mail ainda não foi confirmado.
                </p>
            </AuthCard>
        );
    }

    const isEmailChange = state.result.type === "change_email";

    return (
        <AuthCard
            title={isEmailChange ? "Novo e-mail confirmado" : "E-mail confirmado"}
            description={
                <>
                    {isEmailChange ? "Sua conta agora usa " : "Tudo pronto com "}
                    <strong className="break-all text-fg">{state.result.email}</strong>.
                </>
            }
        >
            {isEmailChange ? (
                <Button as={Link} href="/conta" variant="primary" block>
                    Voltar para a minha conta
                </Button>
            ) : (
                <Button as={Link} href={withNext("/entrar?aviso=email-confirmado", next)} variant="primary" block>
                    Entrar
                </Button>
            )}
        </AuthCard>
    );
}
