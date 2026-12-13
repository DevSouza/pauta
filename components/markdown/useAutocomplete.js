"use client";

// Auto-complete do editor: "@" sugere membros do grupo e "#" sugere discussões (com título e status).
import { useState } from "react";
import { useReferences } from "hooks/groups/useReferences";
import { findTrigger } from "lib/markdownText";

const MAX_ITEMS = 8;
const MIRRORED = [
    "boxSizing",
    "width",
    "padding",
    "borderWidth",
    "borderStyle",
    "fontFamily",
    "fontSize",
    "fontWeight",
    "letterSpacing",
    "lineHeight",
    "tabSize",
];

// Posição (px, relativa à borda do textarea) logo abaixo do caractere `index`, medida numa cópia invisível.
function caretPosition(textarea, index) {
    const style = window.getComputedStyle(textarea);
    const mirror = document.createElement("div");
    for (const property of MIRRORED) mirror.style[property] = style[property];
    Object.assign(mirror.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word" });
    Object.assign(mirror.style, { top: "0", left: "-9999px" });
    mirror.textContent = textarea.value.slice(0, index);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const lineHeight = parseFloat(style.lineHeight) || 20;
    const position = { top: marker.offsetTop + lineHeight - textarea.scrollTop, left: marker.offsetLeft };
    mirror.remove();
    return position;
}

export function useAutocomplete({ groupId, textareaRef, containerRef, onChange, onPickReference }) {
    const [trigger, setTrigger] = useState(null);
    const [active, setActive] = useState(0);
    const { data } = useReferences(groupId, { q: trigger?.char === "#" ? trigger.query : undefined, enabled: Boolean(trigger) });

    let items = [];
    if (trigger?.char === "@") {
        const query = trigger.query.toLowerCase();
        items = (data?.members ?? [])
            .filter((member) => member.username.toLowerCase().includes(query) || member.name.toLowerCase().includes(query))
            .map((member) => ({ key: member.id, insert: `@${member.username}`, member }));
    } else if (trigger?.char === "#") {
        items = (data?.discussions ?? []).map((item) => ({ key: item.id, insert: `#${item.number}`, discussion: item }));
    }
    items = items.slice(0, MAX_ITEMS);
    const index = Math.min(active, Math.max(0, items.length - 1));

    function refresh() {
        const textarea = textareaRef.current;
        if (!textarea || !groupId) return;
        const found = textarea.selectionStart === textarea.selectionEnd ? findTrigger(textarea.value, textarea.selectionStart) : null;
        if (!found) return setTrigger(null);
        if (found.start !== trigger?.start || found.query !== trigger?.query) setActive(0);
        const position = caretPosition(textarea, found.start);
        const box = textarea.getBoundingClientRect();
        const container = containerRef.current.getBoundingClientRect();
        const left = Math.max(0, Math.min(box.left - container.left + position.left, container.width - 300));
        setTrigger({ ...found, top: box.top - container.top + position.top, left });
    }

    function select(item) {
        const textarea = textareaRef.current;
        const text = `${item.insert} `;
        const expected = textarea.value.slice(0, trigger.start) + text + textarea.value.slice(trigger.end);
        textarea.focus();
        textarea.setSelectionRange(trigger.start, trigger.end);
        // insertText entra no histórico nativo (Ctrl+Z); sem suporte, troca o valor direto.
        if (!document.execCommand?.("insertText", false, text) || textarea.value !== expected) {
            onChange?.(expected);
            const caret = trigger.start + text.length;
            requestAnimationFrame(() => textarea.setSelectionRange(caret, caret));
        }
        if (item.discussion) onPickReference?.(item.discussion.number);
        setTrigger(null);
    }

    // Devolve true se a tecla foi usada pela lista.
    function handleKeyDown(event) {
        if (!trigger || items.length === 0 || event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.key === "ArrowDown") setActive((index + 1) % items.length);
        else if (event.key === "ArrowUp") setActive((index - 1 + items.length) % items.length);
        else if (event.key === "Enter" || event.key === "Tab") select(items[index]);
        else if (event.key === "Escape") setTrigger(null);
        else return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    return { trigger, items, index, open: items.length > 0, refresh, select, handleKeyDown, close: () => setTrigger(null) };
}
