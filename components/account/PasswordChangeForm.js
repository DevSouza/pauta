"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import { useState } from "react";
import { mutate as globalMutate } from "swr";
import FormError from "components/ui/FormError";
import { api } from "lib/api";
import Section from "./Section";

export default function PasswordChangeForm() {
    const [values, setValues] = useState({ current: "", next: "", confirmation: "" });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);

    const mismatch = values.confirmation.length > 0 && values.confirmation !== values.next;

    function update(field) {
        return (event) => {
            setValues((current) => ({ ...current, [field]: event.target.value }));
            setSaved(false);
        };
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (mismatch) return;
        setLoading(true);
        setError(null);
        try {
            await api("/api/v1/user/password", {
                method: "PATCH",
                body: { current_password: values.current, new_password: values.next },
            });
            setValues({ current: "", next: "", confirmation: "" });
            setSaved(true);
            // As outras sessões foram encerradas: atualiza a lista.
            globalMutate("/api/v1/sessions");
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <Section title="Senha" description="Ao trocar a senha, todas as outras sessões são encerradas. Esta continua aberta.">
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                <FormError error={error} />
                {saved && (
                    <Flash variant="success" role="status">
                        Senha alterada. As outras sessões foram encerradas.
                    </Flash>
                )}
                <FormControl required>
                    <FormControl.Label>Senha atual</FormControl.Label>
                    <TextInput block type="password" autoComplete="current-password" value={values.current} onChange={update("current")} />
                </FormControl>
                <FormControl required>
                    <FormControl.Label>Nova senha</FormControl.Label>
                    <TextInput block type="password" autoComplete="new-password" maxLength={128} value={values.next} onChange={update("next")} />
                    <FormControl.Caption>Pelo menos 8 caracteres.</FormControl.Caption>
                </FormControl>
                <FormControl required>
                    <FormControl.Label>Repita a nova senha</FormControl.Label>
                    <TextInput
                        block
                        type="password"
                        autoComplete="new-password"
                        maxLength={128}
                        value={values.confirmation}
                        onChange={update("confirmation")}
                        validationStatus={mismatch ? "error" : undefined}
                    />
                    {mismatch && <FormControl.Validation variant="error">As senhas não são iguais.</FormControl.Validation>}
                </FormControl>
                <div>
                    <Button type="submit" variant="primary" loading={loading} disabled={!values.current || !values.next || mismatch}>
                        Trocar senha
                    </Button>
                </div>
            </form>
        </Section>
    );
}
