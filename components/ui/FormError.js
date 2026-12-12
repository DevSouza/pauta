"use client";

import { Flash } from "@primer/react";
import { getErrorMessage } from "lib/api";

/**
 * Erro de formulário/ação no padrão da API: mensagem + ação sugerida (`{ message, action }` do `ApiError`).
 * Aceita `ApiError`, `Error` ou texto; não renderiza nada quando `error` é vazio.
 *
 *   <FormError error={error} />
 */
export default function FormError({ error, className = "" }) {
    const info = getErrorMessage(error);
    if (!info) return null;

    return (
        <Flash variant="danger" className={className} role="alert">
            <p className="font-semibold">{info.message}</p>
            {info.action && <p className="mt-0.5 text-sm">{info.action}</p>}
        </Flash>
    );
}
