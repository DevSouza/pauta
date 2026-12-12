"use client";

import { Suspense, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@primer/react";
import { CommentDiscussionIcon, PlusIcon } from "@primer/octicons-react";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import DiscussionFilters from "components/discussions/DiscussionFilters";
import DiscussionListItem from "components/discussions/DiscussionListItem";
import { useDiscussionList } from "hooks/discussions/useDiscussions";

// Discussões do grupo (aba "Discussões" do cabeçalho do grupo, desenhado por grupos/[groupId]/layout.js).
// Os filtros ficam na URL (?status=&assignee=&author=&tag=&q=&page=), então dá para compartilhar o link de uma busca.
export default function GroupDiscussionsPage() {
    return (
        <Suspense fallback={<LoadingState label="Carregando discussões…" />}>
            <GroupDiscussions />
        </Suspense>
    );
}

function GroupDiscussions() {
    const { groupId } = useParams();
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const filters = useMemo(
        () => ({
            status: searchParams.get("status") || "open",
            assignee: searchParams.get("assignee") || "",
            author: searchParams.get("author") || "",
            tag: searchParams.get("tag") || "",
            q: searchParams.get("q") || "",
            page: Number(searchParams.get("page")) || 1,
        }),
        [searchParams],
    );

    const { data, error, isLoading } = useDiscussionList(groupId, filters);

    const updateFilters = useCallback(
        (next) => {
            const params = new URLSearchParams();
            const merged = { ...filters, ...next };
            // Mudar um filtro (qualquer coisa além da página) volta para a primeira página.
            const filterChanged = ["status", "assignee", "author", "tag", "q"].some((key) => (merged[key] ?? "") !== (filters[key] ?? ""));
            if (filterChanged) merged.page = 1;
            for (const [key, value] of Object.entries(merged)) {
                if (key === "status" && value === "open") continue;
                if (key === "page" && Number(value) === 1) continue;
                if (value) params.set(key, String(value));
            }
            const query = params.toString();
            router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
        },
        [filters, pathname, router],
    );

    const canCreate = data?.permissions?.can_create;
    const newHref = `/grupos/${groupId}/discussoes/nova`;
    const hasFilters = Boolean(filters.q || filters.assignee || filters.author || filters.tag || filters.status !== "open");
    const pagination = data?.pagination;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-xl">Discussões</h2>
                {canCreate && (
                    <Button as={Link} href={newHref} variant="primary" leadingVisual={PlusIcon}>
                        Nova discussão
                    </Button>
                )}
            </div>

            <DiscussionFilters groupId={groupId} value={filters} onChange={updateFilters} />

            <FormError error={error} />
            {isLoading && !data && <LoadingState label="Carregando discussões…" />}

            {data && data.discussions.length === 0 && (
                <EmptyState
                    icon={CommentDiscussionIcon}
                    title={hasFilters ? "Nenhuma discussão encontrada" : "Nenhuma discussão aberta"}
                    description={
                        hasFilters
                            ? "Tente outra busca ou troque os filtros."
                            : canCreate
                              ? "Abra uma discussão para registrar o contexto, os diagramas e a decisão de um assunto."
                              : "Quando alguém abrir uma discussão neste grupo, ela aparece aqui."
                    }
                    primaryAction={canCreate && !hasFilters ? { label: "Abrir uma discussão", href: newHref } : undefined}
                />
            )}

            {data && data.discussions.length > 0 && (
                // isolate: o z-index dos avatares (dica de atribuídos) não passa por cima dos menus dos filtros.
                <ul className="isolate divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                    {data.discussions.map((discussion) => (
                        <DiscussionListItem key={discussion.id} groupId={groupId} discussion={discussion} />
                    ))}
                </ul>
            )}

            {pagination && pagination.total_pages > 1 && (
                <nav aria-label="Páginas" className="flex items-center justify-between gap-3 text-sm text-muted">
                    <Button disabled={pagination.page <= 1} onClick={() => updateFilters({ page: pagination.page - 1 })}>
                        Anterior
                    </Button>
                    <span className="tabular">
                        Página {pagination.page} de {pagination.total_pages} · {pagination.total} discussões
                    </span>
                    <Button disabled={pagination.page >= pagination.total_pages} onClick={() => updateFilters({ page: pagination.page + 1 })}>
                        Próxima
                    </Button>
                </nav>
            )}
        </div>
    );
}
