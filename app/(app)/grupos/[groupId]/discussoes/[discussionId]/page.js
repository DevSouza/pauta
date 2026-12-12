"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ActionList, ActionMenu, Button, IconButton, RelativeTime } from "@primer/react";
import { CheckCircleIcon, IssueReopenedIcon, KebabHorizontalIcon } from "@primer/octicons-react";
import { api } from "lib/api";
import ConfirmDialog from "components/ui/ConfirmDialog";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import RoleLabel from "components/ui/RoleLabel";
import StatusLabel from "components/ui/StatusLabel";
import MarkdownView from "components/markdown/MarkdownView";
import { AssigneeMenu } from "components/discussions/AssigneeMenu";
import CommentComposer from "components/discussions/CommentComposer";
import CommentThread from "components/discussions/CommentThread";
import DiscussionForm from "components/discussions/DiscussionForm";
import ReadOnlyNotice from "components/discussions/ReadOnlyNotice";
import UserName from "components/discussions/UserName";
import { useComments, useDiscussion } from "hooks/discussions/useDiscussions";
import useDocumentTitle from "hooks/useDocumentTitle";

// Página de uma discussão: conteúdo em Markdown (com Mermaid), status, responsável, ações e comentários.
// O que aparece segue `discussion.permissions`, calculadas pela API para o usuário atual.
export default function DiscussionPage() {
    const { groupId, discussionId } = useParams();
    const router = useRouter();
    const groupHref = `/grupos/${groupId}`;

    const { data: discussion, error, isLoading, mutate: mutateDiscussion } = useDiscussion(discussionId);
    const { data: comments, error: commentsError, mutate: mutateComments } = useComments(discussionId);
    useDocumentTitle(discussion ? `#${discussion.number} ${discussion.title}` : null);

    const [editing, setEditing] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [busy, setBusy] = useState(null); // "status" | "assignee"
    const [actionError, setActionError] = useState(null);

    async function refreshAll() {
        await Promise.all([mutateDiscussion(), mutateComments()]);
    }

    async function run(kind, request) {
        setBusy(kind);
        setActionError(null);
        try {
            const updated = await request();
            await mutateDiscussion(updated, { revalidate: false });
            await mutateComments();
        } catch (requestError) {
            setActionError(requestError);
        } finally {
            setBusy(null);
        }
    }

    if (isLoading) return <LoadingState label="Carregando discussão…" />;

    if (error) {
        return error.statusCode === 404 ? (
            <EmptyState
                title="Discussão não encontrada"
                description="Ela pode ter sido excluída, ou você não participa mais deste grupo."
                primaryAction={{ label: "Voltar às discussões", href: groupHref }}
            />
        ) : (
            <FormError error={error} />
        );
    }

    if (!discussion) return null;

    const { permissions } = discussion;
    const isClosed = discussion.status === "closed";
    const hasMenu = permissions.can_edit || permissions.can_delete;

    return (
        <div className="flex w-full flex-col gap-6">
            <header className="flex flex-col gap-3">
                <Link href={groupHref} className="w-fit text-sm font-medium text-muted transition hover:text-fg">
                    <span aria-hidden="true">← </span>Discussões
                </Link>

                {!editing && (
                    <>
                        <div className="flex items-start justify-between gap-3">
                            <h1 className="min-w-0 text-2xl leading-tight break-words sm:text-3xl">
                                {discussion.title} <span className="font-normal text-muted">#{discussion.number}</span>
                            </h1>
                            {hasMenu && (
                                <ActionMenu>
                                    <ActionMenu.Anchor>
                                        <IconButton icon={KebabHorizontalIcon} aria-label="Mais ações da discussão" variant="invisible" />
                                    </ActionMenu.Anchor>
                                    <ActionMenu.Overlay>
                                        <ActionList>
                                            {permissions.can_edit && (
                                                <ActionList.Item onSelect={() => setEditing(true)}>Editar discussão</ActionList.Item>
                                            )}
                                            {permissions.can_delete && (
                                                <ActionList.Item variant="danger" onSelect={() => setConfirmDelete(true)}>
                                                    Excluir discussão
                                                </ActionList.Item>
                                            )}
                                        </ActionList>
                                    </ActionMenu.Overlay>
                                </ActionMenu>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted">
                            <StatusLabel status={discussion.status} />
                            <span className="inline-flex items-center gap-1">
                                aberta por <UserName user={discussion.author} />
                                <RelativeTime date={new Date(discussion.created_at)} lang="pt-BR" />
                            </span>
                            {isClosed && discussion.closed_at && (
                                <span className="inline-flex items-center gap-1">
                                    · fechada
                                    {discussion.closed_by && (
                                        <>
                                            {" "}
                                            por <UserName user={discussion.closed_by} />
                                        </>
                                    )}{" "}
                                    <RelativeTime date={new Date(discussion.closed_at)} lang="pt-BR" />
                                </span>
                            )}
                        </div>
                    </>
                )}
            </header>

            <ReadOnlyNotice discussion={discussion} />

            {editing ? (
                <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
                    <DiscussionForm
                        groupId={groupId}
                        showAssignee={false}
                        initialValues={{ title: discussion.title, content_md: discussion.content_md }}
                        submitLabel="Salvar alterações"
                        onCancel={() => setEditing(false)}
                        onSubmit={async (payload) => {
                            const updated = await api(`/api/v1/discussions/${discussion.id}`, { method: "PATCH", body: payload });
                            await mutateDiscussion(updated, { revalidate: false });
                            setEditing(false);
                        }}
                    />
                </section>
            ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
                    <article className="min-w-0 rounded-2xl border border-border bg-surface p-4 sm:p-6">
                        <MarkdownView content={discussion.content_md} emptyText="Sem descrição." />
                    </article>

                    <aside className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 text-sm lg:self-start">
                        <div className="flex flex-col gap-2">
                            <span className="eyebrow">Responsável</span>
                            {discussion.assignee ? (
                                <UserName user={discussion.assignee} withAvatar showUsername />
                            ) : (
                                <span className="text-muted italic">Sem responsável</span>
                            )}
                            {permissions.can_assign && (
                                <AssigneeMenu
                                    groupId={groupId}
                                    currentAssignee={discussion.assignee}
                                    loading={busy === "assignee"}
                                    onSelect={(assigneeId) =>
                                        run("assignee", () =>
                                            api(`/api/v1/discussions/${discussion.id}/assignee`, {
                                                method: "PATCH",
                                                body: { assignee_id: assigneeId },
                                            }),
                                        )
                                    }
                                />
                            )}
                        </div>

                        {permissions.can_change_status && (
                            <div className="flex flex-col gap-2">
                                <span className="eyebrow">Status</span>
                                <Button
                                    block
                                    leadingVisual={isClosed ? IssueReopenedIcon : CheckCircleIcon}
                                    loading={busy === "status"}
                                    onClick={() =>
                                        run("status", () =>
                                            api(`/api/v1/discussions/${discussion.id}/status`, {
                                                method: "PATCH",
                                                body: { status: isClosed ? "open" : "closed" },
                                            }),
                                        )
                                    }
                                >
                                    {isClosed ? "Reabrir discussão" : "Fechar discussão"}
                                </Button>
                                {!isClosed && (
                                    <span className="text-[13px] text-muted">
                                        Fechada, a discussão vira somente leitura e fica como registro da decisão.
                                    </span>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col gap-2">
                            <span className="eyebrow">Seu papel</span>
                            <RoleLabel role={discussion.viewer_role} />
                        </div>
                    </aside>
                </div>
            )}

            <FormError error={actionError} />

            <section className="flex flex-col gap-4" aria-labelledby="comentarios">
                <h2 id="comentarios" className="text-lg">
                    {discussion.comments_count === 1 ? "1 comentário" : `${discussion.comments_count} comentários`}
                </h2>

                <FormError error={commentsError} />
                {!comments && !commentsError && <LoadingState label="Carregando comentários…" />}
                {(comments?.length > 0 || discussion.events?.length > 0) && (
                    <CommentThread
                        comments={comments ?? []}
                        events={discussion.events}
                        discussionId={discussion.id}
                        onChanged={refreshAll}
                        isModeration={permissions.can_moderate_comments}
                    />
                )}
                {comments?.length === 0 && <p className="text-sm text-muted">Ninguém comentou ainda.</p>}

                {permissions.can_comment && <CommentComposer discussionId={discussion.id} onCreated={refreshAll} />}
            </section>

            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="Excluir discussão"
                description={`A discussão #${discussion.number} e os comentários dela somem para todos os membros do grupo. Digite o título para confirmar.`}
                confirmText={discussion.title}
                confirmLabel="Excluir discussão"
                onConfirm={async () => {
                    await api(`/api/v1/discussions/${discussion.id}`, { method: "DELETE" });
                    router.push(groupHref);
                }}
            />
        </div>
    );
}
