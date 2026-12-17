"use client";

import { Button, Checkbox, Flash } from "@primer/react";
import { useState } from "react";
import useSWR from "swr";
import Section from "components/account/Section";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { api, fetcher } from "lib/api";

export const PREFERENCES_KEY = "/api/v1/notification-preferences";

const TYPES = [
    { type: "mention", label: "Menções", description: "Alguém escreveu @você numa discussão ou comentário." },
    { type: "assigned", label: "Atribuições", description: "Alguém atribuiu você a uma discussão." },
    { type: "new_discussion", label: "Novas discussões", description: "Uma discussão foi publicada num grupo de que você participa." },
];

/**
 * Quais notificações a pessoa quer receber: por tipo, o aviso no Pauta (sino e página Notificações) e o push nos
 * aparelhos em que ativou. Sem o aviso no Pauta não há push daquele tipo.
 */
export default function NotificationPreferencesForm() {
    const { data, error: loadError, mutate } = useSWR(PREFERENCES_KEY, fetcher);
    const [draft, setDraft] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);

    const values = draft ?? data;
    const changed = Boolean(draft && data && TYPES.some(({ type }) => ["in_app", "push"].some((key) => draft[type][key] !== data[type][key])));

    function toggle(type, channel, checked) {
        setSaved(false);
        setDraft((current) => {
            const base = current ?? data;
            const next = { ...base[type], [channel]: checked };
            if (channel === "in_app" && !checked) next.push = false;
            return { ...base, [type]: next };
        });
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setLoading(true);
        setError(null);
        setSaved(false);
        try {
            const updated = await api(PREFERENCES_KEY, { method: "PATCH", body: draft });
            await mutate(updated, { revalidate: false });
            setDraft(null);
            setSaved(true);
        } catch (err) {
            setError(err);
        } finally {
            setLoading(false);
        }
    }

    return (
        <Section
            title="O que avisar"
            description="Escolha, para cada tipo, se quer o aviso no Pauta (sino e página Notificações) e o push nos aparelhos em que ativou as notificações."
        >
            {!values && !loadError && <LoadingState label="Carregando preferências…" />}
            <FormError error={loadError} />

            {values && (
                <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                    <FormError error={error} />
                    {saved && (
                        <Flash variant="success" role="status">
                            Preferências salvas.
                        </Flash>
                    )}

                    <table className="w-full text-sm">
                        <caption className="sr-only">Notificações por tipo e canal</caption>
                        <thead>
                            <tr className="border-b border-border text-left text-[13px] text-muted">
                                <th scope="col" className="pb-2 font-semibold">
                                    Tipo
                                </th>
                                <th scope="col" className="w-20 pb-2 text-center font-semibold">
                                    No Pauta
                                </th>
                                <th scope="col" className="w-20 pb-2 text-center font-semibold">
                                    Push
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                            {TYPES.map(({ type, label, description }) => (
                                <tr key={type}>
                                    <th scope="row" className="py-3 pr-3 text-left font-normal">
                                        <span className="block font-semibold text-fg">{label}</span>
                                        <span className="block text-[13px] text-muted">{description}</span>
                                    </th>
                                    <td className="py-3">
                                        <div className="flex justify-center">
                                            <Checkbox
                                                aria-label={`${label}: aviso no Pauta`}
                                                checked={values[type].in_app}
                                                onChange={(event) => toggle(type, "in_app", event.target.checked)}
                                            />
                                        </div>
                                    </td>
                                    <td className="py-3">
                                        <div className="flex justify-center">
                                            <Checkbox
                                                aria-label={`${label}: push nos aparelhos`}
                                                checked={values[type].push}
                                                disabled={!values[type].in_app}
                                                onChange={(event) => toggle(type, "push", event.target.checked)}
                                            />
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>

                    <p className="text-[13px] text-muted">
                        O push só chega nos aparelhos em que você ativou as notificações (abaixo) e precisa do aviso no Pauta ligado.
                    </p>

                    <div>
                        <Button type="submit" variant="primary" loading={loading} disabled={!changed}>
                            Salvar preferências
                        </Button>
                    </div>
                </form>
            )}
        </Section>
    );
}
