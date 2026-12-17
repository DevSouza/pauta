"use client";

import { FormControl, Textarea } from "@primer/react";
import { useParams } from "next/navigation";
import { useId, useRef, useState } from "react";
import MarkdownToolbar, { runEdit, runFormatAction, shortcutAction, textareaState, useIsMac } from "components/markdown/MarkdownToolbar";
import { continueList } from "components/markdown/markdownFormatting";
import MarkdownView from "components/markdown/MarkdownView";
import SuggestionList from "components/markdown/SuggestionList";
import { useAutocomplete } from "components/markdown/useAutocomplete";
import { extractMentionNames, extractReferenceNumbers } from "lib/markdownText";

const TABS = [
    { id: "write", label: "Escrever" },
    { id: "preview", label: "Visualizar" },
];

// Na edição, repete a regra do servidor: um "#5" ou "@nome" que já era texto comum continua sendo.
function previewLinks(value, saved, picked) {
    if (!saved) return {};
    const oldNumbers = new Set(extractReferenceNumbers(saved.content_md));
    const oldNames = extractMentionNames(saved.content_md);
    const kept = new Set((saved.mentions ?? []).map((name) => name.toLowerCase()));
    return {
        references: extractReferenceNumbers(value).filter(
            (number) => !oldNumbers.has(number) || saved.references?.includes(number) || picked.includes(number),
        ),
        mentions: [...extractMentionNames(value)].filter((name) => !oldNames.has(name) || kept.has(name)),
    };
}

/**
 * Editor de Markdown com abas Escrever / Visualizar (a visualização renderiza Mermaid) e barra de formatação
 * (título, negrito, itálico, citação, código, link, listas, diagrama Mermaid) com atalhos de teclado — ver
 * MarkdownToolbar. Enter numa lista (item, numerada ou tarefa) abre o próximo item; num item vazio, encerra a lista.
 * Componente controlado.
 *
 *   <MarkdownEditor
 *       label="Conteúdo"
 *       value={content}
 *       onChange={setContent}
 *       characterLimit={20000}
 *       required
 *       validationMessage={fieldError}
 *   />
 *
 * Props:
 * - `value`, `onChange(text)`: texto atual e callback (recebe a string, não o evento).
 * - `label` (obrigatório para acessibilidade), `hideLabel` para escondê-lo visualmente.
 * - `name`, `placeholder`, `required`, `disabled`, `autoFocus`, `minHeight` (px, padrão 200).
 * - `characterLimit`: mostra o contador do Primer e marca o campo quando passa do limite.
 * - `caption`: texto de ajuda (padrão: dica de Markdown e Mermaid). `validationMessage`: erro do campo.
 * - `saved`: o post em edição ({ content_md, references, mentions }), para a pré-visualização não marcar o que já
 *   estava escrito sem valer como marcação.
 * - `pickedReferences`, `onPickReference(número)`: na edição, os "#N" escolhidos na lista, que passam a valer mesmo já
 *   estando no texto. Quem salva envia a lista em `picked_references`.
 * - `onSubmitShortcut`: chamado com Ctrl/Cmd+Enter (ex.: enviar comentário).
 */
export default function MarkdownEditor({
    value,
    onChange,
    label,
    hideLabel = false,
    name,
    placeholder = "Escreva em Markdown…",
    required = false,
    disabled = false,
    autoFocus = false,
    minHeight = 200,
    characterLimit,
    caption = "Aceita Markdown e diagramas em blocos ```mermaid. @ menciona alguém e # cita uma discussão (use \\@ e \\# para só escrever).",
    validationMessage,
    onSubmitShortcut,
    id,
    saved,
    pickedReferences = [],
    onPickReference,
}) {
    const [tab, setTab] = useState("write");
    const baseId = useId();
    const fieldId = id ?? `${baseId}-field`;
    const showWrite = tab === "write";
    const textareaRef = useRef(null);
    const isMac = useIsMac();
    const { groupId } = useParams();
    const containerRef = useRef(null);
    const autocomplete = useAutocomplete({ groupId, textareaRef, containerRef, onChange, onPickReference });
    const listId = `${baseId}-suggestions`;

    function format(action) {
        runFormatAction(textareaRef.current, action, onChange);
    }

    function onTabKeyDown(event) {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const next = tab === "write" ? "preview" : "write";
        setTab(next);
        document.getElementById(`${baseId}-tab-${next}`)?.focus();
    }

    function onKeyDown(event) {
        if (autocomplete.handleKeyDown(event)) return;

        if (onSubmitShortcut && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            onSubmitShortcut();
            return;
        }

        // Enter numa lista continua a lista (Shift+Enter quebra a linha sem marcador).
        if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
            const edit = continueList(textareaState(event.currentTarget));
            if (edit) {
                event.preventDefault();
                runEdit(event.currentTarget, edit, onChange);
                return;
            }
        }

        const action = shortcutAction(event, isMac);
        if (action) {
            event.preventDefault();
            format(action);
        }
    }

    return (
        <FormControl id={fieldId} required={required} disabled={disabled}>
            <FormControl.Label visuallyHidden={hideLabel}>{label}</FormControl.Label>

            <div className="w-full rounded-lg border border-border-strong bg-surface focus-within:border-accent">
                {/* Abas à esquerda e barra de formatação à direita; no celular a barra sobe para uma linha própria. */}
                <div className="flex flex-col-reverse gap-1 rounded-t-lg border-b border-border bg-surface-2 px-2 pt-1.5 sm:flex-row sm:items-end sm:justify-between">
                    <div role="tablist" aria-label={`Modo do editor: ${label}`} className="flex gap-1">
                        {TABS.map((t) => {
                            const selected = tab === t.id;
                            return (
                                <button
                                    key={t.id}
                                    id={`${baseId}-tab-${t.id}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={selected}
                                    aria-controls={`${baseId}-panel-${t.id}`}
                                    tabIndex={selected ? 0 : -1}
                                    onClick={() => setTab(t.id)}
                                    onKeyDown={onTabKeyDown}
                                    disabled={disabled}
                                    className={`-mb-px cursor-pointer rounded-t-md border border-b-0 px-3 py-1.5 text-[13px] font-semibold transition disabled:cursor-not-allowed ${
                                        selected ? "border-border bg-surface text-fg" : "border-transparent text-muted hover:text-fg"
                                    }`}
                                >
                                    {t.label}
                                </button>
                            );
                        })}
                    </div>
                    {showWrite && (
                        <div className="pb-1">
                            <MarkdownToolbar onAction={format} disabled={disabled} label={`Formatação: ${label}`} />
                        </div>
                    )}
                </div>

                <div role="tabpanel" id={`${baseId}-panel-write`} aria-labelledby={`${baseId}-tab-write`} hidden={!showWrite} className="p-2">
                    <div ref={containerRef} className="relative">
                        {/* O FormControl do Primer só liga label/legenda a um campo que seja filho direto; aqui o campo fica
                        dentro da aba, então id, required e aria-describedby são ligados à mão (mesmos ids do Primer). */}
                        <Textarea
                            ref={textareaRef}
                            block
                            id={fieldId}
                            required={required}
                            disabled={disabled}
                            aria-invalid={validationMessage ? true : undefined}
                            aria-describedby={
                                [validationMessage && `${fieldId}-validationMessage`, caption && `${fieldId}-caption`].filter(Boolean).join(" ") ||
                                undefined
                            }
                            name={name}
                            value={value}
                            onChange={(event) => {
                                onChange?.(event.target.value);
                                autocomplete.refresh();
                            }}
                            onClick={autocomplete.refresh}
                            onKeyUp={(event) => {
                                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) autocomplete.refresh();
                            }}
                            onBlur={autocomplete.close}
                            aria-autocomplete="list"
                            aria-controls={autocomplete.open ? listId : undefined}
                            aria-activedescendant={autocomplete.open ? `${listId}-${autocomplete.index}` : undefined}
                            onKeyDown={onKeyDown}
                            placeholder={placeholder}
                            autoFocus={autoFocus}
                            resize="vertical"
                            minHeight={minHeight}
                            characterLimit={characterLimit}
                            validationStatus={validationMessage ? "error" : undefined}
                            className="font-mono text-[13px]"
                        />
                        {autocomplete.open && <SuggestionList id={listId} autocomplete={autocomplete} />}
                    </div>
                </div>

                <div
                    role="tabpanel"
                    id={`${baseId}-panel-preview`}
                    aria-labelledby={`${baseId}-tab-preview`}
                    hidden={showWrite}
                    className="overflow-y-auto px-4 py-3"
                    style={{ minHeight }}
                >
                    {!showWrite && (
                        <MarkdownView content={value} emptyText="Nada para visualizar ainda." {...previewLinks(value, saved, pickedReferences)} />
                    )}
                </div>
            </div>

            {caption && <FormControl.Caption>{caption}</FormControl.Caption>}
            {validationMessage && <FormControl.Validation variant="error">{validationMessage}</FormControl.Validation>}
        </FormControl>
    );
}
