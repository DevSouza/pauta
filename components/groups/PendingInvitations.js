"use client";

import { useState } from "react";
import { Button, Label, RelativeTime } from "@primer/react";
import ConfirmDialog from "components/ui/ConfirmDialog";
import FormError from "components/ui/FormError";
import RoleLabel from "components/ui/RoleLabel";
import { api } from "lib/api";

/**
 * Convites pendentes do grupo (Administradores): reenviar e cancelar. `readOnly` (grupo arquivado) esconde o
 * reenviar — cancelar continua disponível, porque só diminui o acesso.
 */
export default function PendingInvitations({ groupId, invitations, onChange, readOnly = false }) {
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState(null);
    const [toRevoke, setToRevoke] = useState(null);
    const [notice, setNotice] = useState(null);

    if (!invitations?.length) {
        return <p className="text-sm text-muted">Nenhum convite pendente.</p>;
    }

    async function resend(invitation) {
        setBusyId(invitation.id);
        setError(null);
        setNotice(null);
        try {
            await api(`/api/v1/groups/${groupId}/invitations/${invitation.id}/resend`, { method: "POST" });
            setNotice(`Convite reenviado para ${invitation.email}, válido por mais 7 dias.`);
            await onChange?.();
        } catch (err) {
            setError(err);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <div className="flex flex-col gap-3">
            <FormError error={error} />
            {notice && <p className="text-sm text-fg-soft">{notice}</p>}
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
                {invitations.map((invitation) => {
                    const expired = invitation.status === "expired";
                    return (
                        <li key={invitation.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="truncate font-medium text-fg">{invitation.email}</span>
                                <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                                    <RoleLabel role={invitation.role} />
                                    {expired ? (
                                        <Label variant="danger">Expirado</Label>
                                    ) : (
                                        <span>
                                            expira <RelativeTime date={new Date(invitation.expires_at)} lang="pt-BR" />
                                        </span>
                                    )}
                                </span>
                            </div>
                            <div className="flex shrink-0 gap-2">
                                {!readOnly && (
                                    <Button size="small" onClick={() => resend(invitation)} loading={busyId === invitation.id}>
                                        Reenviar
                                    </Button>
                                )}
                                <Button size="small" variant="danger" onClick={() => setToRevoke(invitation)}>
                                    Cancelar convite
                                </Button>
                            </div>
                        </li>
                    );
                })}
            </ul>

            <ConfirmDialog
                open={Boolean(toRevoke)}
                onClose={() => setToRevoke(null)}
                title="Cancelar convite"
                description={toRevoke && `O link enviado para ${toRevoke.email} deixa de funcionar.`}
                confirmLabel="Cancelar convite"
                cancelLabel="Voltar"
                onConfirm={async () => {
                    await api(`/api/v1/groups/${groupId}/invitations/${toRevoke.id}`, { method: "DELETE" });
                    await onChange?.();
                }}
            />
        </div>
    );
}
