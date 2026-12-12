"use client";

import { useEffect } from "react";

// Título da aba para páginas client que só conhecem o nome depois de carregar os dados (grupo, discussão).
// O título fixo da rota vem do `metadata` do layout; isto troca pelo específico quando os dados chegam e
// devolve o anterior ao sair da página.
export default function useDocumentTitle(title) {
    useEffect(() => {
        if (!title) return undefined;
        const previous = document.title;
        document.title = `${title} · Pauta`;
        return () => {
            document.title = previous;
        };
    }, [title]);
}
