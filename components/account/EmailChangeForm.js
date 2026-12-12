"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import { useState } from "react";
import FormError from "components/ui/FormError";
import useUser from "hooks/useUser";
import { api } from "lib/api";
import Section from "./Section";

export default function EmailChangeForm() {
    const { user } = useUser();
    const [editing, setEditing] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [pendingEmail, setPendingEmail] = useState(null);

    function reset() {
        setEditing(false);
        setEmail("");
        setPassword("");
        setError(null);
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const result = await api("/api/v1/user", { method: "PATCH", body: { email, password } });
            setPendingEmail(result.pending_email);
            reset();
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <Section title="E-mail" description="Usado para entrar e para receber convites e avisos da conta.">
            <div className="flex flex-col gap-1">
                <span className="text-sm text-muted">E-mail atual</span>
                <span className="font-medium break-all">{user?.email}</span>
            </div>

            {pendingEmail && (
                <Flash variant="success" role="status">
                    <p className="font-semibold">Confirme o novo e-mail.</p>
                    <p className="mt-0.5 text-sm">
                        Enviamos um link para <strong className="break-all">{pendingEmail}</strong>. A troca só acontece quando você abrir o link
                        (vale por 24 horas). Até lá, continue usando o e-mail atual.
                    </p>
                </Flash>
            )}

            {editing ? (
                <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                    <FormError error={error} />
                    <FormControl required>
                        <FormControl.Label>Novo e-mail</FormControl.Label>
                        <TextInput
                            block
                            type="email"
                            name="new-email"
                            autoComplete="email"
                            maxLength={254}
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </FormControl>
                    <FormControl required>
                        <FormControl.Label>Senha atual</FormControl.Label>
                        <TextInput
                            block
                            type="password"
                            name="current-password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                        <FormControl.Caption>Para confirmar que é você.</FormControl.Caption>
                    </FormControl>
                    <div className="flex flex-wrap gap-2">
                        <Button type="submit" variant="primary" loading={loading} disabled={!email.trim() || !password}>
                            Enviar link de confirmação
                        </Button>
                        <Button onClick={reset} disabled={loading}>
                            Cancelar
                        </Button>
                    </div>
                </form>
            ) : (
                <div>
                    <Button onClick={() => setEditing(true)}>Trocar e-mail</Button>
                </div>
            )}
        </Section>
    );
}
