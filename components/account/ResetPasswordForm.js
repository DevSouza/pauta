"use client";

import { Button, FormControl, TextInput } from "@primer/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import { api } from "lib/api";

export default function ResetPasswordForm({ token }) {
    const router = useRouter();
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const mismatch = confirmation.length > 0 && confirmation !== password;

    async function handleSubmit(event) {
        event.preventDefault();
        if (mismatch) return;
        setLoading(true);
        setError(null);
        try {
            await api(`/api/v1/password-resets/${encodeURIComponent(token)}`, { method: "PATCH", body: { password } });
            router.replace("/entrar?aviso=senha-alterada");
        } catch (err) {
            setError(err);
            setLoading(false);
        }
    }

    return (
        <AuthCard
            title="Criar nova senha"
            description="Ao salvar, todas as sessões abertas da sua conta são encerradas."
            footer={
                <>
                    O link expirou? <Link href="/recuperar-senha">Peça outro</Link>
                </>
            }
        >
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                <FormError error={error} />
                <FormControl required>
                    <FormControl.Label>Nova senha</FormControl.Label>
                    <TextInput
                        block
                        type="password"
                        name="password"
                        autoComplete="new-password"
                        maxLength={128}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                    />
                    <FormControl.Caption>Pelo menos 8 caracteres.</FormControl.Caption>
                </FormControl>
                <FormControl required>
                    <FormControl.Label>Repita a nova senha</FormControl.Label>
                    <TextInput
                        block
                        type="password"
                        name="password-confirmation"
                        autoComplete="new-password"
                        maxLength={128}
                        value={confirmation}
                        onChange={(event) => setConfirmation(event.target.value)}
                        validationStatus={mismatch ? "error" : undefined}
                    />
                    {mismatch && <FormControl.Validation variant="error">As senhas não são iguais.</FormControl.Validation>}
                </FormControl>
                <Button type="submit" variant="primary" block loading={loading} disabled={!password || !confirmation || mismatch}>
                    Salvar nova senha
                </Button>
            </form>
        </AuthCard>
    );
}
