"use client";

import { Flash } from "@primer/react";
import { LockIcon } from "@primer/octicons-react";

// Explica por que a discussão está somente leitura: grupo arquivado, discussão fechada ou papel de Leitor.
// Não renderiza nada quando a pessoa pode participar.
export default function ReadOnlyNotice({ discussion, className = "" }) {
    if (!discussion) return null;

    // Rascunho tem o próprio aviso na página (com o botão Publicar).
    if (discussion.status === "draft") return null;

    let message = null;
    if (discussion.group?.archived) {
        message = "Este grupo está arquivado. Tudo fica somente leitura até um administrador desarquivar.";
    } else if (discussion.status === "closed") {
        message = discussion.permissions?.can_change_status
            ? "Esta discussão está fechada e é somente leitura. Reabra para editar ou comentar."
            : "Esta discussão está fechada e é somente leitura.";
    } else if (!discussion.permissions?.can_comment) {
        message = "Você tem papel de Leitor neste grupo: pode acompanhar, mas não comentar.";
    }

    if (!message) return null;

    return (
        <Flash className={className}>
            <span className="flex items-start gap-2">
                <LockIcon className="mt-0.5 shrink-0" />
                <span>{message}</span>
            </span>
        </Flash>
    );
}
