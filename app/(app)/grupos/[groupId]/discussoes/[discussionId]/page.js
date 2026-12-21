"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ActionList, ActionMenu, Button, RelativeTime } from "@primer/react";
import { DownloadIcon, IssueReopenedIcon } from "@primer/octicons-react";
import { api } from "lib/api";
import ConfirmDialog from "components/ui/ConfirmDialog";
import EmptyState from "components/ui/EmptyState";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import StatusLabel from "components/ui/StatusLabel";
import MarkdownView from "components/markdown/MarkdownView";
import { AssigneeList, AssigneeMenu } from "components/discussions/AssigneeMenu";
import CommentComposer from "components/discussions/CommentComposer";
import CommentThread from "components/discussions/CommentThread";
import DiscussionForm from "components/discussions/DiscussionForm";
import DiscussionMeta from "components/discussions/DiscussionMeta";
import ReadOnlyNotice from "components/discussions/ReadOnlyNotice";
import PostHeader from "components/discussions/PostHeader";
import UserName from "components/discussions/UserName";
import { useComments, useDiscussion } from "hooks/discussions/useDiscussions";
import useHighlightPost from "hooks/discussions/useHighlightPost";
import useDocumentTitle from "hooks/useDocumentTitle";
import { toggleTask } from "lib/markdownText";
import { downloadMarkdown } from "lib/discussionExport";

// Página de uma discussão: conteúdo em Markdown (com Mermaid), status, pessoas atribuídas, ações e comentários.
// O que aparece segue `discussion.permissions`, calculadas pela API para o usuário atual.
export default function DiscussionPage() {
    const { groupId, discussionId } = useParams();
    const router = useRouter();
    const groupHref = `/grupos/${groupId}`;

    const { data: discussion, error, isLoading, mutate: mutateDiscussion } = useDiscussion(discussionId);
    const { data: comments, error: commentsError, mutate: mutateComments } = useComments(discussionId);
    useDocumentTitle(discussion ? `#${discussion.number} ${discussion.title}` : null);

    useHighlightPost(discussionId);

    const [editing, setEditing] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [busy, setBusy] = useState(null); // "status" | "assignees" | "tags" | "dates" | "publish"
    const [actionError, setActionError] = useState(null);

    async function refreshAll() {
        await Promise.all([mutateDiscussion(), mutateComments()]);
    }

    // Fechar ou reabrir: botões ao lado de "Comentar" (fechar) e no lugar do campo de comentário (reabrir).
    function changeStatus(status) {
        return run("status", () => api(`/api/v1/discussions/${discussionId}/status`, { method: "PATCH", body: { status } }));
    }

    // Caixinha "- [ ]": é uma edição do texto. base_revision recusa se alguém editou depois que a página carregou.
    async function saveTask(line, checked) {
        const content = toggleTask(discussion.content_md, line, checked);
        if (content === null) return;
        try {
            const body = { content_md: content, base_revision: discussion.revisions_count };
            await mutateDiscussion(await api(`/api/v1/discussions/${discussionId}`, { method: "PATCH", body }), { revalidate: false });
        } catch (taskError) {
            await mutateDiscussion();
            throw taskError;
        }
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
    const isDraft = discussion.status === "draft";

    return (
        <div className="flex w-full flex-col gap-6">
            <header className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 print:hidden">
                    <Link href={groupHref} className="w-fit text-sm font-medium text-muted transition hover:text-fg">
                        <span aria-hidden="true">← </span>Discussões
                    </Link>
                    {!editing && !isDraft && (
                        <ActionMenu>
                            <ActionMenu.Button size="small" leadingVisual={DownloadIcon}>
                                Exportar
                            </ActionMenu.Button>
                            <ActionMenu.Overlay width="small">
                                <ActionList>
                                    <ActionList.Item onSelect={() => window.print()}>Exportar para PDF</ActionList.Item>
                                    <ActionList.Item onSelect={() => downloadMarkdown(discussion, comments ?? [])}>Baixar Markdown</ActionList.Item>
                                </ActionList>
                            </ActionMenu.Overlay>
                        </ActionMenu>
                    )}
                </div>

                {!editing && (
                    <>
                        <h1 className="min-w-0 text-2xl leading-tight break-words sm:text-3xl">
                            {discussion.title} <span className="font-normal text-muted">#{discussion.number}</span>
                        </h1>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted">
                            <StatusLabel status={discussion.status} />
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

            {isDraft && !editing && (
                <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-muted">Este é um rascunho: só você vê. Ao publicar, o grupo passa a ver e as menções são avisadas.</p>
                    {permissions.can_publish && (
                        <Button
                            variant="primary"
                            loading={busy === "publish"}
                            onClick={() => run("publish", () => api(`/api/v1/discussions/${discussion.id}/publish`, { method: "POST" }))}
                        >
                            Publicar
                        </Button>
                    )}
                </div>
            )}

            {editing ? (
                <section className="rounded-2xl border border-border bg-surface p-4 sm:p-6">
                    <DiscussionForm
                        groupId={groupId}
                        showAssignee={false}
                        initialValues={{ title: discussion.title, content_md: discussion.content_md }}
                        saved={discussion}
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
                    {/* O conteúdo da discussão é o primeiro post da conversa: mesmo cartão e cabeçalho dos comentários. */}
                    <article
                        id={`post-${discussion.id}`}
                        className="scroll-mt-24 min-w-0 self-start overflow-hidden rounded-xl border border-border bg-surface"
                        aria-label={`Discussão aberta por ${discussion.author?.name ?? "alguém"}`}
                    >
                        <PostHeader
                            postId={discussion.id}
                            author={discussion.author}
                            createdAt={discussion.created_at}
                            edited={discussion.edited}
                            editedAt={discussion.edited_at}
                            actionsLabel="Ações da discussão"
                            actions={[
                                permissions.can_edit && { label: "Editar", onSelect: () => setEditing(true) },
                                permissions.can_delete && { label: "Excluir", danger: true, onSelect: () => setConfirmDelete(true) },
                            ].filter(Boolean)}
                        />
                        <div className="px-4 py-3 sm:px-5 sm:py-4">
                            <MarkdownView
                                content={discussion.content_md}
                                emptyText="Sem descrição."
                                references={discussion.references}
                                mentions={discussion.mentions}
                                onToggleTask={permissions.can_edit ? saveTask : undefined}
                            />
                        </div>
                    </article>

                    <aside className="flex flex-col gap-5 rounded-2xl border border-border bg-surface p-4 text-sm lg:self-start">
                        <div className="flex flex-col gap-2">
                            <div className="flex min-h-7 items-center justify-between gap-2">
                                <span className="eyebrow">Atribuídos</span>
                                {permissions.can_assign && (
                                    <AssigneeMenu
                                        groupId={groupId}
                                        selectedIds={discussion.assignees.map((assignee) => assignee.id)}
                                        loading={busy === "assignees"}
                                        onChange={(assigneeIds) =>
                                            run("assignees", () =>
                                                api(`/api/v1/discussions/${discussion.id}/assignees`, {
                                                    method: "PUT",
                                                    body: { assignee_ids: assigneeIds },
                                                }),
                                            )
                                        }
                                    />
                                )}
                            </div>
                            <AssigneeList assignees={discussion.assignees} />
                        </div>
                        <DiscussionMeta
                            groupId={groupId}
                            discussion={discussion}
                            canManage={permissions.can_assign}
                            busy={busy}
                            onSaveTags={(tagIds) =>
                                run("tags", () => api(`/api/v1/discussions/${discussion.id}/tags`, { method: "PUT", body: { tag_ids: tagIds } }))
                            }
                            onSaveDates={(dates) =>
                                run("dates", () => api(`/api/v1/discussions/${discussion.id}/dates`, { method: "PUT", body: dates }))
                            }
                        />
                    </aside>
                </div>
            )}

            <FormError error={actionError} />

            {/* Rascunho ainda não tem conversa. */}
            <section className={isDraft ? "hidden" : "flex flex-col gap-4"} aria-labelledby="comentarios">
                <h2 id="comentarios" className="sr-only">
                    Comentários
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

                {permissions.can_comment && (
                    <div className="print:hidden">
                        <CommentComposer
                            discussionId={discussion.id}
                            onCreated={refreshAll}
                            canClose={permissions.can_change_status}
                            closing={busy === "status"}
                            onClose={() => changeStatus("closed")}
                        />
                    </div>
                )}

                {/* Fechada: no lugar do campo de comentário, quem pode reabrir vê o botão (como no GitHub). */}
                {isClosed && permissions.can_change_status && (
                    <div className="print:hidden flex flex-col items-start gap-3 rounded-xl border border-border bg-surface-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-muted">Esta discussão está fechada. Reabra para voltar a comentar.</p>
                        <Button leadingVisual={IssueReopenedIcon} loading={busy === "status"} onClick={() => changeStatus("open")}>
                            Reabrir discussão
                        </Button>
                    </div>
                )}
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
