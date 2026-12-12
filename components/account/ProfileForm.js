"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import { useState } from "react";
import FormError from "components/ui/FormError";
import useUser from "hooks/useUser";
import { api } from "lib/api";
import Section from "./Section";

export default function ProfileForm() {
    const { user, mutate } = useUser();
    const [name, setName] = useState(user?.name ?? "");
    const [username, setUsername] = useState(user?.username ?? "");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);

    const changed = name.trim() !== user?.name || username !== user?.username;

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError(null);
        setSaved(false);
        try {
            const updated = await api("/api/v1/user", { method: "PATCH", body: { name, username } });
            const { pending_email: _pending, ...profile } = updated;
            await mutate(profile, { revalidate: false });
            setName(profile.name);
            setUsername(profile.username);
            setSaved(true);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <Section title="Perfil" description="Seu nome e username aparecem para os membros dos seus grupos.">
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                <FormError error={error} />
                {saved && (
                    <Flash variant="success" role="status">
                        Perfil atualizado.
                    </Flash>
                )}
                <FormControl required>
                    <FormControl.Label>Nome</FormControl.Label>
                    <TextInput
                        block
                        name="name"
                        autoComplete="name"
                        maxLength={100}
                        value={name}
                        onChange={(event) => {
                            setName(event.target.value);
                            setSaved(false);
                        }}
                    />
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
                        value={username}
                        onChange={(event) => {
                            setUsername(event.target.value);
                            setSaved(false);
                        }}
                    />
                    <FormControl.Caption>
                        De 3 a 30 caracteres: letras sem acento, números ou _. Menções a você continuam funcionando se você trocar.
                    </FormControl.Caption>
                </FormControl>
                <div>
                    <Button type="submit" variant="primary" loading={loading} disabled={!changed}>
                        Salvar perfil
                    </Button>
                </div>
            </form>
        </Section>
    );
}
