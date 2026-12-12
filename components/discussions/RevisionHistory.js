"use client";

import { useState } from "react";
import useSWR from "swr";
import { Dialog, RelativeTime } from "@primer/react";
import { fetcher } from "lib/api";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import MarkdownView from "components/markdown/MarkdownView";
import UserName from "components/discussions/UserName";

/**
 * Histórico de versões de uma discussão ou de um comentário, num diálogo: à esquerda (em cima, no celular) a lista de
 * versões, da mais recente para a original, com quem editou e quando; à direita o conteúdo da versão escolhida.
 *
 * Props: `postId`, `open`, `onClose()`, `title` (título do diálogo).
 */
export default function RevisionHistory({ postId, open, onClose, title = "Histórico de edições" }) {
    // Só busca com o diálogo aberto; cada abertura revalida (pega a edição que acabou de acontecer).
    const {
        data: versions,
        error,
        isLoading,
    } = useSWR(open ? `/api/v1/posts/${postId}/revisions` : null, fetcher, {
        revalidateOnMount: true,
    });
    const [selectedId, setSelectedId] = useState(null);

    if (!open) return null;

    const selected = versions?.find((version) => version.id === selectedId) ?? versions?.[0];

    return (
        <Dialog title={title} width="xlarge" onClose={onClose}>
            {isLoading && <LoadingState label="Carregando versões…" />}
            <FormError error={error} />

            {versions && selected && (
                <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
                    <ol className="flex flex-col gap-1" aria-label="Versões">
                        {versions.map((version, index) => {
                            const isSelected = version.id === selected.id;
                            return (
                                <li key={version.id}>
                                    <button
                                        type="button"
                                        aria-current={isSelected ? "true" : undefined}
                                        onClick={() => setSelectedId(version.id)}
                                        className={`flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left text-[13px] transition ${
                                            isSelected ? "border-accent/40 bg-accent/10" : "border-transparent hover:bg-surface-2"
                                        }`}
                                    >
                                        <span className="font-semibold text-fg">
                                            {index === 0
                                                ? "Versão atual"
                                                : version.original
                                                  ? "Versão original"
                                                  : `Versão ${versions.length - index}`}
                                        </span>
                                        <span className="flex flex-wrap items-center gap-x-1 text-muted">
                                            <UserName user={version.editor} />
                                            <RelativeTime date={new Date(version.created_at)} lang="pt-BR" />
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ol>

                    <section className="min-w-0 rounded-xl border border-border" aria-label="Conteúdo da versão">
                        <header className="border-b border-border bg-surface-2 px-4 py-2 text-[13px] text-muted">
                            Editado por <UserName user={selected.editor} /> em {new Date(selected.created_at).toLocaleString("pt-BR")}
                        </header>
                        <div className="flex flex-col gap-3 px-4 py-3">
                            {selected.title !== undefined && <h3 className="text-lg leading-tight">{selected.title}</h3>}
                            <MarkdownView
                                content={selected.content_md}
                                emptyText="Sem descrição."
                                references={selected.references}
                                mentions={selected.mentions}
                            />
                        </div>
                    </section>
                </div>
            )}
        </Dialog>
    );
}
