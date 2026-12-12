"use client";

import { Spinner } from "@primer/react";

/**
 * Carregamento de uma página ou seção.
 *
 *   <LoadingState label="Carregando discussões…" />
 */
export default function LoadingState({ label = "Carregando…", className = "" }) {
    return (
        <div role="status" className={`flex flex-col items-center justify-center gap-3 py-16 text-sm text-muted ${className}`}>
            <Spinner size="medium" srText={null} />
            <span>{label}</span>
        </div>
    );
}
