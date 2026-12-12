"use client";

import Link from "next/link";
import { Button, Flash, Label } from "@primer/react";
import { ArchiveIcon, PeopleIcon, PlusIcon } from "@primer/octicons-react";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import PageHeader from "components/ui/PageHeader";
import { useGroups, useMyInvitations } from "hooks/groups/useGroups";

// Tela inicial depois do login: os grupos do usuário.
export default function GroupsPage() {
    const { data: groups, error, isLoading } = useGroups();
    const { data: invitations } = useMyInvitations();
    const pendingInvitations = invitations?.length ?? 0;

    return (
        <div className="flex flex-col gap-8">
            <PageHeader
                title="Grupos"
                description="Espaços privados onde o time discute e registra decisões."
                actions={
                    <Button as={Link} href="/grupos/novo" variant="primary" leadingVisual={PlusIcon}>
                        Novo grupo
                    </Button>
                }
            />

            {pendingInvitations > 0 && (
                <Flash>
                    Você tem {pendingInvitations === 1 ? "1 convite pendente" : `${pendingInvitations} convites pendentes`}.{" "}
                    <Link href="/convites" className="font-semibold underline underline-offset-2">
                        Ver convites
                    </Link>
                </Flash>
            )}

            {isLoading && <LoadingState label="Carregando grupos…" />}
            <FormError error={error} />

            {groups?.length === 0 && (
                <EmptyState
                    icon={PeopleIcon}
                    title="Você ainda não participa de nenhum grupo"
                    description="Crie um grupo para o seu time ou aceite um convite recebido por e-mail."
                    primaryAction={{ label: "Criar grupo", href: "/grupos/novo" }}
                    secondaryAction={{ label: "Ver convites", href: "/convites" }}
                />
            )}

            {groups?.length > 0 && (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {groups.map((group) => (
                        <li key={group.id} className="min-w-0">
                            <GroupCard group={group} />
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function GroupCard({ group }) {
    const discussions = group.open_discussions_count;
    const members = group.members_count;

    return (
        <Link
            href={`/grupos/${group.id}`}
            // no-underline!: o Primer sublinha todo link no hover com uma regra que vence as utilitárias sem o "!".
            className={`card card-hover flex h-full flex-col gap-3 p-5 no-underline! focus-visible:outline-2 ${group.archived_at ? "opacity-80" : ""}`}
        >
            <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 text-lg leading-snug break-words">{group.name}</h2>
            </div>
            {group.description ? (
                <p className="line-clamp-2 text-sm text-muted">{group.description}</p>
            ) : (
                <p className="text-sm text-muted italic">Sem descrição</p>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[13px] text-muted">
                <span>{discussions === 1 ? "1 discussão aberta" : `${discussions} discussões abertas`}</span>
                <span aria-hidden="true">·</span>
                <span>{members === 1 ? "1 membro" : `${members} membros`}</span>
                {group.archived_at && (
                    <Label variant="attention" className="ml-auto">
                        <ArchiveIcon size={12} className="mr-1" />
                        Arquivado
                    </Label>
                )}
            </div>
        </Link>
    );
}
