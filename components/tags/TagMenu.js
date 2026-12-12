"use client";

import { ActionList, ActionMenu } from "@primer/react";
import { TagIcon } from "@primer/octicons-react";
import TagLabel from "components/tags/TagLabel";
import { useTags } from "hooks/groups/useReferences";

// Mesmo limite da API (models/tag.js, MAX_TAGS_PER_DISCUSSION).
const MAX_TAGS = 10;

// Seleção múltipla das tags do grupo. Cada clique chama `onChange(ids)` com a lista nova completa.
export default function TagMenu({ groupId, selectedIds = [], onChange, loading = false }) {
    const { data: tags, error } = useTags(groupId);
    const selected = new Set(selectedIds);

    function toggle(id) {
        if (selected.has(id)) onChange(selectedIds.filter((value) => value !== id));
        else if (selected.size < MAX_TAGS) onChange([...selectedIds, id]);
    }

    return (
        <ActionMenu>
            <ActionMenu.Button size="small" leadingVisual={TagIcon} disabled={loading}>
                {loading ? "Salvando…" : "Escolher tags"}
            </ActionMenu.Button>
            <ActionMenu.Overlay width="medium">
                <ActionList selectionVariant="multiple" role="menu" aria-label="Tags da discussão">
                    {error && <ActionList.Item disabled>Não foi possível carregar as tags.</ActionList.Item>}
                    {tags?.length === 0 && (
                        <ActionList.Item disabled>Nenhuma tag cadastrada. Um Administrador cadastra em Configurações.</ActionList.Item>
                    )}
                    {tags?.map((tag) => (
                        <ActionList.Item
                            key={tag.id}
                            role="menuitemcheckbox"
                            selected={selected.has(tag.id)}
                            aria-checked={selected.has(tag.id)}
                            disabled={!selected.has(tag.id) && selected.size >= MAX_TAGS}
                            onSelect={(event) => {
                                event.preventDefault();
                                toggle(tag.id);
                            }}
                        >
                            <TagLabel tag={tag} />
                        </ActionList.Item>
                    ))}
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}
