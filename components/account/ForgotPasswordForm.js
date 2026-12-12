"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import Link from "next/link";
import { useState } from "react";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import { api } from "lib/api";

export default function ForgotPasswordForm() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [sent, setSent] = useState(false);

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError(null);
        try {
            await api("/api/v1/password-resets", { method: "POST", body: { email } });
            setSent(true);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthCard
            title="Esqueci minha senha"
            description="Informe o e-mail da sua conta. Enviamos um link para você criar uma nova senha."
            footer={
                <>
                    Lembrou? <Link href="/entrar">Entrar</Link>
                </>
            }
        >
            {sent ? (
                <Flash variant="success" role="status">
                    <p className="font-semibold">Confira seu e-mail.</p>
                    <p className="mt-0.5 text-sm">
                        Se houver uma conta com <strong className="break-all">{email}</strong>, o link chega em instantes. Ele vale por 1 hora.
                    </p>
                </Flash>
            ) : (
                <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                    <FormError error={error} />
                    <FormControl required>
                        <FormControl.Label>E-mail</FormControl.Label>
                        <TextInput
                            block
                            type="email"
                            name="email"
                            autoComplete="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </FormControl>
                    <Button type="submit" variant="primary" block loading={loading} disabled={!email.trim()}>
                        Enviar link
                    </Button>
                </form>
            )}
        </AuthCard>
    );
}
