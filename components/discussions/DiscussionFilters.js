"use client";

import { useEffect, useState } from "react";
import { ActionList, ActionMenu, SegmentedControl, TextInput } from "@primer/react";
import { PersonIcon, SearchIcon, TagIcon } from "@primer/octicons-react";
import TagLabel from "components/tags/TagLabel";
import { useTags } from "hooks/groups/useReferences";

// Filtros da lista de discussões. Componente controlado: `value` = { status, assignee, author, tag, q } (strings, como
// na URL) e `onChange(novosFiltros)`.

const STATUS_OPTIONS = [
    { value: "open", label: "Abertas" },
    { value: "closed", label: "Fechadas" },
    { value: "all", label: "Todas" },
    { value: "draft", label: "Rascunhos" },
];

const ASSIGNEE_OPTIONS = [
    { value: "", label: "Qualquer atribuição" },
    { value: "me", label: "Atribuídas a mim" },
    { value: "none", label: "Sem atribuição" },
];

const AUTHOR_OPTIONS = [
    { value: "", label: "Qualquer autor" },
    { value: "me", label: "Criadas por mim" },
];

function labelOf(options, value) {
    return (options.find((option) => option.value === (value ?? "")) ?? options[0]).label;
}

export default function DiscussionFilters({ groupId, value, onChange }) {
    const { data: tags } = useTags(groupId);
    const [search, setSearch] = useState(value.q ?? "");

    // Busca com atraso curto: não dispara uma requisição a cada tecla.
    useEffect(() => {
        const handle = setTimeout(() => {
            if ((value.q ?? "") !== search.trim()) onChange({ ...value, q: search.trim() });
        }, 350);
        return () => clearTimeout(handle);
    }, [search, value, onChange]);

    const statusIndex = Math.max(
        0,
        STATUS_OPTIONS.findIndex((option) => option.value === (value.status || "open")),
    );

    return (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SegmentedControl
                aria-label="Status das discussões"
                size="small"
                onChange={(index) => onChange({ ...value, status: STATUS_OPTIONS[index].value })}
            >
                {STATUS_OPTIONS.map((option, index) => (
                    <SegmentedControl.Button key={option.value} selected={index === statusIndex}>
                        {option.label}
                    </SegmentedControl.Button>
                ))}
            </SegmentedControl>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <TextInput
                    aria-label="Buscar discussões"
                    leadingVisual={SearchIcon}
                    placeholder="Buscar por título, conteúdo ou #número"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    className="w-full sm:w-72"
                    type="search"
                />
                <div className="flex flex-wrap gap-2">
                    <FilterMenu
                        icon={PersonIcon}
                        label={labelOf(ASSIGNEE_OPTIONS, value.assignee)}
                        options={ASSIGNEE_OPTIONS}
                        selected={value.assignee ?? ""}
                        onSelect={(assignee) => onChange({ ...value, assignee })}
                        ariaLabel="Filtrar por atribuição"
                    />
                    <FilterMenu
                        label={labelOf(AUTHOR_OPTIONS, value.author)}
                        options={AUTHOR_OPTIONS}
                        selected={value.author ?? ""}
                        onSelect={(author) => onChange({ ...value, author })}
                        ariaLabel="Filtrar por autor"
                    />
                    {(tags?.length > 0 || value.tag) && (
                        <TagFilter tags={tags ?? []} selected={value.tag ?? ""} onSelect={(tag) => onChange({ ...value, tag })} />
                    )}
                </div>
            </div>
        </div>
    );
}

function TagFilter({ tags, selected, onSelect }) {
    const current = tags.find((tag) => tag.id === selected);
    // Link antigo para uma tag que já foi excluída: avisa, em vez de parecer que não há filtro.
    const label = current?.name ?? (selected ? "Tag excluída" : "Qualquer tag");
    const options = [{ id: "" }, ...tags];

    return (
        <ActionMenu>
            <ActionMenu.Button size="small" leadingVisual={TagIcon} aria-label={`Filtrar por tag: ${label}`}>
                {label}
            </ActionMenu.Button>
            <ActionMenu.Overlay width="medium">
                <ActionList selectionVariant="single" role="menu" aria-label="Filtrar por tag">
                    {options.map((tag) => (
                        <ActionList.Item
                            key={tag.id}
                            role="menuitemradio"
                            selected={tag.id === selected}
                            aria-checked={tag.id === selected}
                            onSelect={() => onSelect(tag.id)}
                        >
                            {tag.id ? <TagLabel tag={tag} /> : "Qualquer tag"}
                        </ActionList.Item>
                    ))}
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}

function FilterMenu({ icon, label, options, selected, onSelect, ariaLabel }) {
    return (
        <ActionMenu>
            <ActionMenu.Button size="small" leadingVisual={icon} aria-label={`${ariaLabel}: ${label}`}>
                {label}
            </ActionMenu.Button>
            <ActionMenu.Overlay width="medium">
                <ActionList selectionVariant="single" role="menu" aria-label={ariaLabel}>
                    {options.map((option) => (
                        <ActionList.Item
                            key={option.value}
                            role="menuitemradio"
                            selected={option.value === selected}
                            aria-checked={option.value === selected}
                            onSelect={() => onSelect(option.value)}
                        >
                            {option.label}
                        </ActionList.Item>
                    ))}
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}
