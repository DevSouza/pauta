"use client";

import { useParams, useRouter } from "next/navigation";
import { api } from "lib/api";
import FormError from "components/ui/FormError";
import LoadingState from "components/ui/LoadingState";
import PageHeader from "components/ui/PageHeader";
import DiscussionForm from "components/discussions/DiscussionForm";
import { useDiscussionList } from "hooks/discussions/useDiscussions";

// Nova discussão (Escritor ou acima). Depois de criar, vai para a página da discussão.
export default function NewDiscussionPage() {
    const { groupId } = useParams();
    const router = useRouter();
    const groupHref = `/grupos/${groupId}`;

    // A lista traz o papel do usuário e se o grupo está arquivado; per_page=1 deixa a resposta pequena.
    const { data, error, isLoading } = useDiscussionList(groupId, { per_page: 1 });
    const canCreate = data?.permissions?.can_create;

    return (
        <div className="flex w-full flex-col gap-6">
            <PageHeader
                title="Nova discussão"
                description="Registre o assunto, o contexto e a proposta. O time comenta até chegar a uma decisão."
                back={{ href: groupHref, label: "Discussões" }}
            />

            {isLoading && <LoadingState />}
            <FormError error={error} />

            {data && !canCreate && (
                <FormError
                    error={{
                        message: data.group.archived
                            ? "Este grupo está arquivado e é somente leitura."
                            : "Seu papel neste grupo não permite abrir discussões.",
                        action: data.group.archived
                            ? "Um administrador precisa desarquivar o grupo."
                            : "É preciso ser Escritor ou acima. Peça a um administrador do grupo.",
                    }}
                />
            )}

            {canCreate && (
                <DiscussionForm
                    groupId={groupId}
                    submitLabel="Publicar"
                    onSaveDraft={async (payload) => {
                        const body = { ...payload, draft: true };
                        const created = await api(`/api/v1/groups/${groupId}/discussions`, { method: "POST", body });
                        router.push(`/grupos/${groupId}/discussoes/${created.id}`);
                    }}
                    onCancel={() => router.push(groupHref)}
                    onSubmit={async (payload) => {
                        const created = await api(`/api/v1/groups/${groupId}/discussions`, { method: "POST", body: payload });
                        router.push(`/grupos/${groupId}/discussoes/${created.id}`);
                    }}
                />
            )}
        </div>
    );
}
