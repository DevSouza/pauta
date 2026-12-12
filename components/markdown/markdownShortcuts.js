// Botões da barra de formatação do MarkdownEditor e seus atalhos de teclado. Módulo puro (sem React nem Primer),
// testado em tests/unit/markdownFormatting.test.js; os ícones ficam em MarkdownToolbar.js.
//
// Os atalhos seguem os do GitHub. `key` compara com event.key (letras) e `code` com event.code (teclas usadas com
// Shift, cujo símbolo muda conforme o layout: no ABNT2, Shift+8 é "*" e Shift+. é ">").

export const TOOLBAR_GROUPS = [
    [
        { action: "heading", label: "Título" },
        { action: "bold", label: "Negrito", shortcut: { key: "b", display: "B" } },
        { action: "italic", label: "Itálico", shortcut: { key: "i", display: "I" } },
        { action: "quote", label: "Citação", shortcut: { shift: true, code: "Period", display: "." } },
        { action: "code", label: "Código", shortcut: { key: "e", display: "E" } },
        { action: "link", label: "Link", shortcut: { key: "k", display: "K" } },
    ],
    [
        { action: "bulletList", label: "Lista", shortcut: { shift: true, code: "Digit8", display: "8" } },
        { action: "numberedList", label: "Lista numerada", shortcut: { shift: true, code: "Digit7", display: "7" } },
        { action: "taskList", label: "Lista de tarefas" },
    ],
    [{ action: "mermaid", label: "Diagrama Mermaid" }],
];

const BUTTONS = TOOLBAR_GROUPS.flat();

// Texto do tooltip: "CTRL + B | Negrito", "CTRL + SHIFT + 8 | Lista", "⌘ + B | Negrito" no Mac, ou só o nome.
export function hintFor(button, isMac) {
    if (!button.shortcut) return button.label;
    const keys = [isMac ? "⌘" : "CTRL", button.shortcut.shift && "SHIFT", button.shortcut.display].filter(Boolean);
    return `${keys.join(" + ")} | ${button.label}`;
}

// Valor de aria-keyshortcuts para leitores de tela, ex.: "Control+B" ou "Meta+Shift+8".
export function ariaShortcut(shortcut, isMac) {
    if (!shortcut) return undefined;
    return [isMac ? "Meta" : "Control", shortcut.shift && "Shift", shortcut.display].filter(Boolean).join("+");
}

// Ação correspondente a um keydown, ou null. Ignora Alt: no Windows, AltGr chega como Ctrl+Alt e é usado para
// digitar caracteres (ex.: "/" e "?" no ABNT2).
export function shortcutAction(event, isMac) {
    const modifier = isMac ? event.metaKey : event.ctrlKey;
    if (!modifier || event.altKey) return null;

    const button = BUTTONS.find(({ shortcut }) => {
        if (!shortcut || Boolean(shortcut.shift) !== event.shiftKey) return false;
        return shortcut.code ? event.code === shortcut.code : event.key?.toLowerCase() === shortcut.key;
    });
    return button?.action ?? null;
}
