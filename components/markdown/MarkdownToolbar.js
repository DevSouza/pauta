"use client";

import {
    BoldIcon,
    CodeIcon,
    HeadingIcon,
    ItalicIcon,
    LinkIcon,
    ListOrderedIcon,
    ListUnorderedIcon,
    QuoteIcon,
    TasklistIcon,
    WorkflowIcon,
} from "@primer/octicons-react";
import { IconButton } from "@primer/react";
import { Fragment, useSyncExternalStore } from "react";
import { applyEdit, applyFormat } from "components/markdown/markdownFormatting";
import { ariaShortcut, hintFor, TOOLBAR_GROUPS } from "components/markdown/markdownShortcuts";

export { shortcutAction } from "components/markdown/markdownShortcuts";

const ICONS = {
    heading: HeadingIcon,
    bold: BoldIcon,
    italic: ItalicIcon,
    quote: QuoteIcon,
    code: CodeIcon,
    link: LinkIcon,
    bulletList: ListUnorderedIcon,
    numberedList: ListOrderedIcon,
    taskList: TasklistIcon,
    mermaid: WorkflowIcon,
};

const subscribe = () => () => {};

function detectMac() {
    const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent;
    return /mac|iphone|ipad|ipod/i.test(platform);
}

// true no Mac (atalhos com ⌘). No servidor e na hidratação é false; o cliente corrige logo depois.
export function useIsMac() {
    return useSyncExternalStore(subscribe, detectMac, () => false);
}

// Aplica a ação ao textarea. Usa execCommand("insertText") para a edição entrar no histórico nativo (Ctrl+Z desfaz
// a formatação); se o navegador não suportar, troca o valor via onChange e reposiciona a seleção.
export function runFormatAction(textarea, action, onChange) {
    if (!textarea) return;
    runEdit(textarea, applyFormat(action, textareaState(textarea)), onChange);
}

export function textareaState(textarea) {
    return { value: textarea.value, selectionStart: textarea.selectionStart, selectionEnd: textarea.selectionEnd };
}

// Aplica uma edição de markdownFormatting ({ start, end, text, selectionStart, selectionEnd }) ao textarea.
export function runEdit(textarea, edit, onChange) {
    const expected = applyEdit(textarea.value, edit);

    textarea.focus();
    textarea.setSelectionRange(edit.start, edit.end);

    let inserted = false;
    try {
        inserted = document.execCommand("insertText", false, edit.text);
    } catch {
        inserted = false;
    }

    if (inserted && textarea.value === expected) {
        textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
        return;
    }

    onChange?.(expected);
    requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
}

/**
 * Barra de formatação do MarkdownEditor: título, negrito, itálico, citação, código, link, listas e diagrama Mermaid.
 * Cada botão tem tooltip com o atalho, ex.: "CTRL + B | Negrito" (no Mac, "⌘ + B | Negrito").
 *
 * Props: `onAction(action)`, `disabled`, `label` (nome acessível da barra).
 */
export default function MarkdownToolbar({ onAction, disabled = false, label = "Formatação" }) {
    const isMac = useIsMac();

    return (
        <div role="toolbar" aria-label={label} className="flex flex-wrap items-center gap-0.5">
            {TOOLBAR_GROUPS.map((group, groupIndex) => (
                <Fragment key={group[0].action}>
                    {groupIndex > 0 && <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />}
                    {group.map((button) => (
                        <IconButton
                            key={button.action}
                            icon={ICONS[button.action]}
                            aria-label={button.label}
                            description={hintFor(button, isMac)}
                            aria-keyshortcuts={ariaShortcut(button.shortcut, isMac)}
                            variant="invisible"
                            size="small"
                            disabled={disabled}
                            // Não tira o foco do textarea ao clicar: a seleção continua lá para a ação usar.
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => onAction?.(button.action)}
                        />
                    ))}
                </Fragment>
            ))}
        </div>
    );
}
