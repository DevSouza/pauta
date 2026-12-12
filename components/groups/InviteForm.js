"use client";

import { useState } from "react";
import { Button, Flash, FormControl, Select, TextInput } from "@primer/react";
import FormError from "components/ui/FormError";
import { ROLE_DESCRIPTIONS, ROLE_NAMES, ROLES } from "components/ui/RoleLabel";
import { api } from "lib/api";

/**
 * Formulário de convite por e-mail (Administradores). Chama `onInvited(invitation)` depois de enviar.
 *
 *   <InviteForm groupId={group.id} onInvited={() => mutateInvitations()} />
 */
export default function InviteForm({ groupId, onInvited }) {
    const [email, setEmail] = useState("");
    const [role, setRole] = useState("commenter");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    const [sentTo, setSentTo] = useState(null);

    async function handleSubmit(event) {
        event.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        setError(null);
        setSentTo(null);
        try {
            const invitation = await api(`/api/v1/groups/${groupId}/invitations`, { method: "POST", body: { email, role } });
            setSentTo(invitation.email);
            setEmail("");
            await onInvited?.(invitation);
        } catch (err) {
            setError(err);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]">
                <FormControl required>
                    <FormControl.Label>E-mail</FormControl.Label>
                    <TextInput
                        block
                        type="email"
                        autoComplete="off"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="pessoa@empresa.com"
                    />
                </FormControl>
                <FormControl>
                    <FormControl.Label>Papel</FormControl.Label>
                    <Select block value={role} onChange={(event) => setRole(event.target.value)}>
                        {ROLES.map((value) => (
                            <Select.Option key={value} value={value}>
                                {ROLE_NAMES[value]}
                            </Select.Option>
                        ))}
                    </Select>
                </FormControl>
            </div>
            <p className="text-[13px] text-muted">
                <strong className="font-semibold text-fg-soft">{ROLE_NAMES[role]}:</strong> {ROLE_DESCRIPTIONS[role]} O convite vale 7 dias e só a
                conta com este e-mail pode aceitar.
            </p>

            <FormError error={error} />
            {sentTo && <Flash variant="success">Convite enviado para {sentTo}.</Flash>}

            <div>
                <Button type="submit" variant="primary" loading={submitting} disabled={!email.trim()}>
                    Enviar convite
                </Button>
            </div>
        </form>
    );
}
