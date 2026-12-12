"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import Link from "next/link";
import { useState } from "react";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import { api } from "lib/api";
import { safeNextOrNull, withNext } from "lib/safeNext";

export default function SignupForm({ next, defaultEmail = "" }) {
    const [values, setValues] = useState({ name: "", username: "", email: defaultEmail, password: "" });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [sentTo, setSentTo] = useState(null);
    const [resendState, setResendState] = useState(null);

    const nextPath = safeNextOrNull(next);

    function update(field) {
        return (event) => setValues((current) => ({ ...current, [field]: event.target.value }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const result = await api("/api/v1/users", { method: "POST", body: { ...values, ...(nextPath ? { next: nextPath } : {}) } });
            setSentTo(result.email);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    async function resend() {
        setResendState("sending");
        try {
            await api("/api/v1/email-verifications", { method: "POST", body: { email: sentTo, ...(nextPath ? { next: nextPath } : {}) } });
            setResendState("sent");
        } catch (err) {
            setResendState(null);
            setError(err);
        }
    }

    if (sentTo) {
        return (
            <AuthCard
                title="Confira seu e-mail"
                description={
                    <>
                        Enviamos um link de confirmação para <strong className="break-all text-fg">{sentTo}</strong>. Abra o link para ativar sua
                        conta. Ele vale por 48 horas.
                    </>
                }
                footer={
                    <>
                        Já confirmou? <Link href={withNext("/entrar", next)}>Entrar</Link>
                    </>
                }
            >
                <FormError error={error} />
                {resendState === "sent" ? (
                    <Flash variant="success" role="status">
                        Enviamos um novo link. Use o mais recente.
                    </Flash>
                ) : (
                    <p className="text-sm text-muted">
                        Não chegou? Confira o spam ou{" "}
                        <Button variant="link" onClick={resend} disabled={resendState === "sending"} className="align-baseline">
                            envie um novo link
                        </Button>
                        .
                    </p>
                )}
            </AuthCard>
        );
    }

    return (
        <AuthCard
            title="Criar conta"
            description="Registre as decisões do seu time num só lugar."
            footer={
                <>
                    Já tem conta? <Link href={withNext("/entrar", next)}>Entrar</Link>
                </>
            }
        >
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                <FormError error={error} />

                <FormControl required>
                    <FormControl.Label>Nome</FormControl.Label>
                    <TextInput block name="name" autoComplete="name" maxLength={100} value={values.name} onChange={update("name")} />
                </FormControl>

                <FormControl required>
                    <FormControl.Label>Username</FormControl.Label>
                    <TextInput
                        block
                        name="username"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        maxLength={30}
                        leadingVisual="@"
                        value={values.username}
                        onChange={update("username")}
                    />
                    <FormControl.Caption>
                        De 3 a 30 caracteres: letras sem acento, números ou _. Aparece para os membros dos seus grupos.
                    </FormControl.Caption>
                </FormControl>

                <FormControl required>
                    <FormControl.Label>E-mail</FormControl.Label>
                    <TextInput block type="email" name="email" autoComplete="email" maxLength={254} value={values.email} onChange={update("email")} />
                </FormControl>

                <FormControl required>
                    <FormControl.Label>Senha</FormControl.Label>
                    <TextInput
                        block
                        type="password"
                        name="password"
                        autoComplete="new-password"
                        maxLength={128}
                        value={values.password}
                        onChange={update("password")}
                    />
                    <FormControl.Caption>Pelo menos 8 caracteres.</FormControl.Caption>
                </FormControl>

                <Button type="submit" variant="primary" block loading={loading}>
                    Criar conta
                </Button>
            </form>
        </AuthCard>
    );
}
