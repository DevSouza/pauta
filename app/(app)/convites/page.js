"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, RelativeTime } from "@primer/react";
import { MailIcon } from "@primer/octicons-react";
import { mutate as globalMutate } from "swr";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import PageHeader from "components/ui/PageHeader";
import RoleLabel from "components/ui/RoleLabel";
import { GROUPS_KEY, useMyInvitations } from "hooks/groups/useGroups";
import { api } from "lib/api";

// Convites pendentes para o e-mail do usuário. Aceitar ou recusar usa o id do convite.
export default function InvitationsPage() {
    const router = useRouter();
    const { data: invitations, error, isLoading, mutate } = useMyInvitations();
    const [busy, setBusy] = useState(null);
    const [actionError, setActionError] = useState(null);

    async function respond(invitation, action) {
        setBusy(`${invitation.id}:${action}`);
        setActionError(null);
        try {
            await api(`/api/v1/invitations/${invitation.id}/${action}`, { method: "POST" });
            await Promise.all([mutate(), globalMutate(GROUPS_KEY)]);
            if (action === "accept") router.push(`/grupos/${invitation.group.id}`);
        } catch (err) {
            setActionError(err);
        } finally {
            setBusy(null);
        }
    }

    return (
        <div className="flex flex-col gap-8">
            <PageHeader title="Convites" description="Convites para grupos enviados para o seu e-mail." />

            {isLoading && <LoadingState />}
            <FormError error={error || actionError} />

            {invitations?.length === 0 && (
                <EmptyState
                    icon={MailIcon}
                    title="Nenhum convite pendente"
                    description="Quando alguém te convidar para um grupo, o convite aparece aqui e no seu e-mail."
                    primaryAction={{ label: "Ver meus grupos", href: "/grupos" }}
                />
            )}

            {invitations?.length > 0 && (
                <ul className="flex flex-col gap-3">
                    {invitations.map((invitation) => (
                        <li key={invitation.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 flex-col gap-1.5">
                                <span className="text-lg font-semibold break-words text-fg">{invitation.group.name}</span>
                                <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                                    <span>Convite de {invitation.invited_by?.name ?? "alguém"} como</span>
                                    <RoleLabel role={invitation.role} />
                                    <span>
                                        · expira <RelativeTime date={new Date(invitation.expires_at)} lang="pt-BR" />
                                    </span>
                                </span>
                            </div>
                            <div className="flex shrink-0 gap-2">
                                <Button
                                    onClick={() => respond(invitation, "decline")}
                                    loading={busy === `${invitation.id}:decline`}
                                    disabled={Boolean(busy)}
                                >
                                    Recusar
                                </Button>
                                <Button
                                    variant="primary"
                                    onClick={() => respond(invitation, "accept")}
                                    loading={busy === `${invitation.id}:accept`}
                                    disabled={Boolean(busy)}
                                >
                                    Aceitar
                                </Button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
