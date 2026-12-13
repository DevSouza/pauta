"use client";

// Seleção múltipla em menu: os cliques mudam só um rascunho local, e `onChange(ids)` é chamado uma vez, ao fechar.
// Salvar a cada clique perdia escolhas: o segundo clique saía antes da resposta do primeiro, sem ele na lista.
import { useState } from "react";

export default function useDeferredSelection({ selectedIds, onChange, loading = false }) {
    const [draft, setDraft] = useState(null); // null = menu fechado

    function onOpenChange(open) {
        if (open) {
            // Enquanto salva, `selectedIds` ainda é a lista antiga.
            if (!loading) setDraft(selectedIds);
            return;
        }
        setDraft(null);
        if (!draft) return;
        const changed = draft.length !== selectedIds.length || draft.some((id) => !selectedIds.includes(id));
        if (changed) onChange(draft);
    }

    return { open: draft !== null, onOpenChange, ids: draft ?? selectedIds, setIds: setDraft };
}
