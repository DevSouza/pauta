"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Button, Flash, Label, UnderlineNav } from "@primer/react";
import { ArchiveIcon, CommentDiscussionIcon, GearIcon, PeopleIcon } from "@primer/octicons-react";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import { useGroup } from "hooks/groups/useGroups";
import useDocumentTitle from "hooks/useDocumentTitle";

// Cabeçalho do grupo com as abas Discussões | Membros | Configurações. As páginas de discussões (frente 2C) e as de
// membros/configurações (2B) são renderizadas dentro. A página só aparece depois de confirmar o acesso ao grupo: para
// quem não é membro, mostra "Grupo não encontrado" (a API responde 404 sem revelar se o grupo existe).
export default function GroupLayout({ children }) {
    const { groupId } = useParams();
    const pathname = usePathname();
    const { data: group, error, isLoading, mutate } = useGroup(groupId);
    useDocumentTitle(group?.name);

    if (isLoading) return <LoadingState label="Carregando grupo…" />;

    if (error?.statusCode === 404) {
        return (
            <EmptyState
                icon={PeopleIcon}
                title="Grupo não encontrado"
                description="O grupo não existe, foi excluído ou você não faz parte dele. Se alguém te convidou, aceite o convite primeiro."
                primaryAction={{ label: "Ver meus grupos", href: "/grupos" }}
                secondaryAction={{ label: "Ver convites", href: "/convites" }}
            />
        );
    }

    if (error || !group) {
        return (
            <div className="flex flex-col gap-4">
                <FormError error={error} />
                <Button className="w-fit" onClick={() => mutate()}>
                    Tentar de novo
                </Button>
            </div>
        );
    }

    const base = `/grupos/${group.id}`;

    // Dentro de uma discussão a página ocupa tudo: ela tem o próprio título, o link de volta e o aviso de arquivado.
    if (pathname.startsWith(`${base}/discussoes/`) && pathname !== `${base}/discussoes/nova`) return children;
    const tabs = [
        {
            href: base,
            label: "Discussões",
            icon: CommentDiscussionIcon,
            counter: group.open_discussions_count,
            active: pathname === base || pathname.startsWith(`${base}/discussoes`),
        },
        { href: `${base}/membros`, label: "Membros", icon: PeopleIcon, counter: group.members_count, active: pathname.startsWith(`${base}/membros`) },
    ];
    if (group.role === "admin") {
        tabs.push({ href: `${base}/configuracoes`, label: "Configurações", icon: GearIcon, active: pathname.startsWith(`${base}/configuracoes`) });
    }

    return (
        <div className="flex flex-col gap-6">
            <header className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <Link href="/grupos" className="w-fit text-sm font-medium text-muted transition hover:text-fg">
                        <span aria-hidden="true">← </span>
                        Grupos
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <h1 className="min-w-0 text-2xl leading-tight break-words sm:text-3xl">{group.name}</h1>
                        {group.archived_at && (
                            <Label variant="attention">
                                <ArchiveIcon size={12} className="mr-1" />
                                Arquivado
                            </Label>
                        )}
                    </div>
                    {group.description && <p className="max-w-3xl text-[15px] text-muted">{group.description}</p>}
                </div>

                <UnderlineNav aria-label={`Seções do grupo ${group.name}`}>
                    {tabs.map((tab) => (
                        <UnderlineNav.Item
                            key={tab.href}
                            as={Link}
                            href={tab.href}
                            icon={tab.icon}
                            counter={tab.counter}
                            aria-current={tab.active ? "page" : undefined}
                        >
                            {tab.label}
                        </UnderlineNav.Item>
                    ))}
                </UnderlineNav>

                {group.archived_at && (
                    <Flash variant="warning">
                        Este grupo está arquivado e é somente leitura: ninguém cria, edita ou comenta discussões.
                        {group.role === "admin" && (
                            <>
                                {" "}
                                <Link href={`${base}/configuracoes`} className="font-semibold underline underline-offset-2">
                                    Desarquivar
                                </Link>
                            </>
                        )}
                    </Flash>
                )}
            </header>

            {children}
        </div>
    );
}
