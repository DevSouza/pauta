"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, FormControl, Textarea, TextInput } from "@primer/react";
import { mutate } from "swr";
import FormError from "components/ui/FormError";
import PageHeader from "components/ui/PageHeader";
import { GROUPS_KEY } from "hooks/groups/useGroups";
import { api } from "lib/api";

const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;

export default function NewGroupPage() {
    const router = useRouter();
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        setError(null);
        try {
            const group = await api("/api/v1/groups", { method: "POST", body: { name, description } });
            await mutate(GROUPS_KEY);
            router.push(`/grupos/${group.id}`);
        } catch (err) {
            setError(err);
            setSubmitting(false);
        }
    }

    return (
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
            <PageHeader
                back={{ href: "/grupos", label: "Grupos" }}
                title="Novo grupo"
                description="Você vai ser o Administrador e poderá convidar as pessoas por e-mail."
            />

            <form onSubmit={handleSubmit} className="card flex flex-col gap-6 p-5 sm:p-6">
                <FormControl required>
                    <FormControl.Label>Nome do grupo</FormControl.Label>
                    <TextInput
                        block
                        autoFocus
                        value={name}
                        maxLength={NAME_MAX}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="Ex.: Produto, Financeiro, Cliente Acme"
                    />
                    <FormControl.Caption>
                        {name.trim().length}/{NAME_MAX} caracteres
                    </FormControl.Caption>
                </FormControl>

                <FormControl>
                    <FormControl.Label>Descrição (opcional)</FormControl.Label>
                    <Textarea
                        block
                        rows={3}
                        resize="vertical"
                        value={description}
                        maxLength={DESCRIPTION_MAX}
                        onChange={(event) => setDescription(event.target.value)}
                        placeholder="Sobre o que este grupo discute?"
                    />
                    <FormControl.Caption>
                        {description.length}/{DESCRIPTION_MAX} caracteres
                    </FormControl.Caption>
                </FormControl>

                <FormError error={error} />

                <div className="flex flex-wrap justify-end gap-2">
                    <Button as={Link} href="/grupos">
                        Cancelar
                    </Button>
                    <Button type="submit" variant="primary" loading={submitting} disabled={!name.trim()}>
                        Criar grupo
                    </Button>
                </div>
            </form>
        </div>
    );
}
