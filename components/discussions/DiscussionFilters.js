"use client";

import { useEffect, useState } from "react";
import { ActionList, ActionMenu, SegmentedControl, TextInput } from "@primer/react";
import { PersonIcon, SearchIcon } from "@primer/octicons-react";

// Filtros da lista de discussões. Componente controlado: `value` = { status, assignee, author, q } (strings, como
// na URL) e `onChange(novosFiltros)`.

const STATUS_OPTIONS = [
    { value: "open", label: "Abertas" },
    { value: "closed", label: "Fechadas" },
    { value: "all", label: "Todas" },
];

const ASSIGNEE_OPTIONS = [
    { value: "", label: "Qualquer responsável" },
    { value: "me", label: "Sob minha responsabilidade" },
    { value: "none", label: "Sem responsável" },
];

const AUTHOR_OPTIONS = [
    { value: "", label: "Qualquer autor" },
    { value: "me", label: "Criadas por mim" },
];

function labelOf(options, value) {
    return (options.find((option) => option.value === (value ?? "")) ?? options[0]).label;
}

export default function DiscussionFilters({ value, onChange }) {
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
                <div className="flex gap-2">
                    <FilterMenu
                        icon={PersonIcon}
                        label={labelOf(ASSIGNEE_OPTIONS, value.assignee)}
                        options={ASSIGNEE_OPTIONS}
                        selected={value.assignee ?? ""}
                        onSelect={(assignee) => onChange({ ...value, assignee })}
                        ariaLabel="Filtrar por responsável"
                    />
                    <FilterMenu
                        label={labelOf(AUTHOR_OPTIONS, value.author)}
                        options={AUTHOR_OPTIONS}
                        selected={value.author ?? ""}
                        onSelect={(author) => onChange({ ...value, author })}
                        ariaLabel="Filtrar por autor"
                    />
                </div>
            </div>
        </div>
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
