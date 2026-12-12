"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button, Flash } from "@primer/react";
import useSWR, { mutate as globalMutate } from "swr";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import RoleLabel, { ROLE_DESCRIPTIONS } from "components/ui/RoleLabel";
import { GROUPS_KEY, MY_INVITATIONS_KEY } from "hooks/groups/useGroups";
import useUser, { USER_KEY } from "hooks/useUser";
import { api, fetcher } from "lib/api";

// Página aberta pelo link do e-mail de convite. Funciona sem login:
// - sem sessão → mostra o convite e manda para Entrar/Criar conta, voltando para cá depois (`?next=`);
// - logado com o e-mail convidado → Aceitar/Recusar;
// - logado com outro e-mail → explica e oferece sair para entrar com a conta certa.
export default function InvitationPage() {
    const { token } = useParams();
    const router = useRouter();
    const { user, isLoading: userLoading } = useUser({ redirectOnUnauthorized: false });
    // A chave inclui o usuário: o mesmo convite mostra mais dados quando a sessão é da conta convidada.
    const {
        data: invitation,
        error,
        isLoading,
    } = useSWR(userLoading ? null : [`/api/v1/invitations/${token}`, user?.id ?? "anon"], ([path]) => fetcher(path));
    const [busy, setBusy] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [declined, setDeclined] = useState(false);

    const here = `/convites/${token}`;

    if (userLoading || isLoading) {
        return (
            <AuthCard>
                <LoadingState label="Carregando convite…" />
            </AuthCard>
        );
    }

    if (error) {
        return (
            <AuthCard
                title="Convite não encontrado"
                description="O link pode estar incompleto, ter sido substituído por um convite mais novo ou o grupo pode ter sido excluído."
                footer={<Link href={user ? "/grupos" : "/entrar"}>{user ? "Ir para meus grupos" : "Entrar no Pauta"}</Link>}
            >
                {error.statusCode !== 404 && <FormError error={error} />}
            </AuthCard>
        );
    }

    async function respond(action) {
        setBusy(action);
        setActionError(null);
        try {
            const result = await api(`/api/v1/invitations/${token}/${action}`, { method: "POST" });
            await Promise.all([globalMutate(GROUPS_KEY), globalMutate(MY_INVITATIONS_KEY)]);
            if (action === "accept") {
                router.push(`/grupos/${result.group_id}`);
            } else {
                setDeclined(true);
                setBusy(null);
            }
        } catch (err) {
            setActionError(err);
            setBusy(null);
        }
    }

    async function switchAccount() {
        setBusy("logout");
        try {
            await api("/api/v1/sessions", { method: "DELETE" });
        } catch {
            // Sessão já expirada: segue para o login do mesmo jeito.
        }
        await globalMutate(USER_KEY, undefined, { revalidate: false });
        router.replace(`/entrar?next=${encodeURIComponent(here)}`);
    }

    const { group, invited_by: inviter, role } = invitation;
    const status = declined ? "declined" : invitation.status;
    const description = (
        <>
            <strong className="font-semibold text-fg">{inviter?.name ?? "Alguém"}</strong> convidou você para o grupo{" "}
            <strong className="font-semibold text-fg">{group.name}</strong>.
        </>
    );

    return (
        <AuthCard title="Convite para um grupo" description={description} footer={user ? <Link href="/grupos">Ir para meus grupos</Link> : null}>
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm text-fg-soft">
                    <span>Papel:</span>
                    <RoleLabel role={role} />
                </div>
                <p className="text-[13px] text-muted">{ROLE_DESCRIPTIONS[role]}</p>
                {group.description && <p className="text-[13px] text-muted">{group.description}</p>}
                <p className="text-[13px] text-muted">
                    Para: <span className="font-medium text-fg-soft">{invitation.email ?? invitation.email_hint}</span>
                </p>
            </div>

            <StatusContent
                status={status}
                invitation={invitation}
                user={user}
                here={here}
                busy={busy}
                actionError={actionError}
                onRespond={respond}
                onSwitchAccount={switchAccount}
            />
        </AuthCard>
    );
}

function StatusContent({ status, invitation, user, here, busy, actionError, onRespond, onSwitchAccount }) {
    const next = encodeURIComponent(here);

    if (status !== "pending") {
        const messages = {
            accepted: "Este convite já foi aceito.",
            declined: "Convite recusado. Se mudar de ideia, peça um novo convite a um Administrador do grupo.",
            revoked: "Este convite foi cancelado por um Administrador do grupo.",
            expired: "Este convite expirou. Peça um novo convite a um Administrador do grupo.",
        };
        return (
            <Flash variant={status === "accepted" ? "success" : "warning"}>
                {messages[status] ?? "Este convite não está mais disponível."}
                {status === "accepted" && user && invitation.email_matches && (
                    <>
                        {" "}
                        <Link href={`/grupos/${invitation.group.id}`} className="font-semibold underline underline-offset-2">
                            Abrir o grupo
                        </Link>
                    </>
                )}
            </Flash>
        );
    }

    if (!user) {
        return (
            <div className="flex flex-col gap-4">
                <p className="text-sm text-fg-soft">
                    Entre com a conta do e-mail <strong className="font-semibold">{invitation.email_hint}</strong> para aceitar.
                    {!invitation.has_account && " Se ainda não tem conta, crie uma com esse mesmo e-mail."}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                    <Button as={Link} href={`/entrar?next=${next}`} variant={invitation.has_account ? "primary" : "default"} block>
                        Entrar
                    </Button>
                    <Button as={Link} href={`/cadastro?next=${next}`} variant={invitation.has_account ? "default" : "primary"} block>
                        Criar conta
                    </Button>
                </div>
            </div>
        );
    }

    if (!invitation.email_matches) {
        return (
            <div className="flex flex-col gap-4">
                <Flash variant="warning">
                    Você entrou como <strong>{user.email}</strong>, mas o convite foi enviado para <strong>{invitation.email_hint}</strong>. Só a
                    conta desse e-mail pode aceitar.
                </Flash>
                <Button onClick={onSwitchAccount} loading={busy === "logout"} block>
                    Sair e entrar com outra conta
                </Button>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <FormError error={actionError} />
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
                <Button variant="primary" block onClick={() => onRespond("accept")} loading={busy === "accept"} disabled={Boolean(busy)}>
                    Aceitar convite
                </Button>
                <Button block onClick={() => onRespond("decline")} loading={busy === "decline"} disabled={Boolean(busy)}>
                    Recusar
                </Button>
            </div>
        </div>
    );
}
