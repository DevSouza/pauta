// Formatação de Markdown para a barra de ferramentas do MarkdownEditor. Funções puras: recebem o texto e a seleção
// atual e devolvem a edição a aplicar, sem tocar no DOM (testadas em tests/unit/markdownFormatting.test.js).
//
//   const edit = applyFormat("bold", { value, selectionStart, selectionEnd });
//   // edit = { start, end, text, selectionStart, selectionEnd }
//   // → trocar value.slice(start, end) por `text` e depois selecionar [selectionStart, selectionEnd] no texto novo.
//
// As ações alternam: aplicar de novo sobre um trecho já formatado remove a formatação.

const MERMAID_TEMPLATE_BODY = "flowchart LR\n    A[Início] --> B[Fim]";

// Marcadores de lista no começo da linha (tarefa, item, numerado), mantendo a indentação no grupo 1.
const LIST_MARKER = /^(\s*)([-*+] \[[ xX]\] |[-*+] |\d+\. )/;
const TASK_LINE = /^\s*[-*+] \[[ xX]\] /;
const BULLET_LINE = /^\s*[-*+] (?!\[[ xX]\] )/;
const NUMBERED_LINE = /^\s*\d+\. /;
const QUOTE_LINE = /^> ?/;
const HEADING_LINE = /^#{1,6} /;

// Envolve a seleção com marcadores (negrito, itálico, código em linha). Espaços nas pontas ficam de fora, para não
// gerar "**palavra **", que o Markdown não reconhece.
function wrap({ value, selectionStart: s, selectionEnd: e }, prefix, suffix = prefix) {
    const selected = value.slice(s, e);

    // Já formatado em volta da seleção ("**|palavra|**"): remove os marcadores.
    if (s >= prefix.length && value.slice(s - prefix.length, s) === prefix && value.slice(e, e + suffix.length) === suffix) {
        return {
            start: s - prefix.length,
            end: e + suffix.length,
            text: selected,
            selectionStart: s - prefix.length,
            selectionEnd: e - prefix.length,
        };
    }

    // Seleção inclui os marcadores ("|**palavra**|"): remove os marcadores.
    if (selected.length >= prefix.length + suffix.length && selected.startsWith(prefix) && selected.endsWith(suffix)) {
        const inner = selected.slice(prefix.length, selected.length - suffix.length);
        return { start: s, end: e, text: inner, selectionStart: s, selectionEnd: s + inner.length };
    }

    const leading = selected.match(/^\s*/)[0];
    const core = selected.slice(leading.length).trimEnd();
    const trailing = selected.slice(leading.length + core.length);
    const coreStart = s + leading.length + prefix.length;

    return {
        start: s,
        end: e,
        text: `${leading}${prefix}${core}${suffix}${trailing}`,
        selectionStart: coreStart,
        selectionEnd: coreStart + core.length,
    };
}

// Linhas inteiras tocadas pela seleção. Uma seleção que termina logo depois de uma quebra de linha não inclui a
// linha seguinte.
function selectedLines({ value, selectionStart: s, selectionEnd: e }) {
    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    const effectiveEnd = e > s && value[e - 1] === "\n" ? e - 1 : e;
    let lineEnd = value.indexOf("\n", effectiveEnd);
    if (lineEnd === -1) lineEnd = value.length;
    return { lineStart, lineEnd, lines: value.slice(lineStart, lineEnd).split("\n") };
}

// Prefixo por linha (título, citação, listas). Se todas as linhas com conteúdo já têm o prefixo, remove; senão aplica
// em todas. `stripLists` troca o tipo de lista em vez de empilhar marcadores ("- 1. item").
function prefixLines(state, { matches, makePrefix, stripLists = false }) {
    const { selectionStart: s, selectionEnd: e } = state;
    const { lineStart, lineEnd, lines } = selectedLines(state);
    const contentLines = lines.filter((line) => line.trim() !== "");
    const removing = contentLines.length > 0 && contentLines.every((line) => matches.test(line));

    let counter = 0;
    const newLines = lines.map((line) => {
        if (removing) return line.replace(matches, "");
        if (line.trim() === "" && lines.length > 1) return line; // linha em branco no meio de uma seleção
        const base = stripLists ? line.replace(LIST_MARKER, "$1") : line;
        return makePrefix(counter++) + base;
    });
    const text = newLines.join("\n");

    // Cursor sem seleção numa linha só: acompanha o texto (fica depois do prefixo numa linha vazia).
    if (s === e && lines.length === 1) {
        const caret = Math.max(lineStart, s + (text.length - lines[0].length));
        return { start: lineStart, end: lineEnd, text, selectionStart: caret, selectionEnd: caret };
    }

    return { start: lineStart, end: lineEnd, text, selectionStart: lineStart, selectionEnd: lineStart + text.length };
}

// Garante que um bloco (```) fique em linhas próprias, separado do texto ao redor por uma linha em branco.
function blockPadding(value, start, end) {
    let before = "";
    if (start > 0) before = value[start - 1] === "\n" ? (start > 1 && value[start - 2] !== "\n" ? "\n" : "") : "\n\n";

    let after = "";
    if (end < value.length) after = value[end] === "\n" ? (value[end + 1] !== "\n" ? "\n" : "") : "\n\n";

    return { before, after };
}

function codeBlock(state, info, defaultBody) {
    const { value, selectionStart: s, selectionEnd: e } = state;
    const body = value.slice(s, e) || defaultBody;
    const { before, after } = blockPadding(value, s, e);
    const opening = `${before}\`\`\`${info}\n`;
    return {
        start: s,
        end: e,
        text: `${opening}${body}\n\`\`\`${after}`,
        selectionStart: s + opening.length,
        selectionEnd: s + opening.length + body.length,
    };
}

function code(state) {
    const selected = state.value.slice(state.selectionStart, state.selectionEnd);
    if (selected.includes("\n")) return codeBlock(state, "", "");
    return wrap(state, "`");
}

function link(state) {
    const { value, selectionStart: s, selectionEnd: e } = state;
    const selected = value.slice(s, e).trim();

    // Selecionou um endereço: ele vira o destino e o cursor vai para o texto do link.
    if (/^https?:\/\/\S+$/i.test(selected)) {
        return { start: s, end: e, text: `[](${selected})`, selectionStart: s + 1, selectionEnd: s + 1 };
    }

    // Selecionou um texto (ou nada): ele vira o texto do link e "url" fica selecionado para ser substituído.
    const urlStart = s + selected.length + 3; // "[" + texto + "]("
    if (!selected) {
        return { start: s, end: e, text: "[](url)", selectionStart: s + 1, selectionEnd: s + 1 };
    }
    return { start: s, end: e, text: `[${selected}](url)`, selectionStart: urlStart, selectionEnd: urlStart + 3 };
}

const FORMATTERS = {
    heading: (state) => prefixLines(state, { matches: HEADING_LINE, makePrefix: () => "### " }),
    bold: (state) => wrap(state, "**"),
    italic: (state) => wrap(state, "_"),
    quote: (state) => prefixLines(state, { matches: QUOTE_LINE, makePrefix: () => "> " }),
    code,
    link,
    bulletList: (state) => prefixLines(state, { matches: BULLET_LINE, makePrefix: () => "- ", stripLists: true }),
    numberedList: (state) => prefixLines(state, { matches: NUMBERED_LINE, makePrefix: (index) => `${index + 1}. `, stripLists: true }),
    taskList: (state) => prefixLines(state, { matches: TASK_LINE, makePrefix: () => "- [ ] ", stripLists: true }),
    mermaid: (state) => codeBlock(state, "mermaid", MERMAID_TEMPLATE_BODY),
};

export const FORMAT_ACTIONS = Object.keys(FORMATTERS);

export function applyFormat(action, state) {
    const formatter = FORMATTERS[action];
    if (!formatter) throw new Error(`Formatação desconhecida: ${action}`);
    return formatter(state);
}

// Item de lista para o Enter continuar: indentação, marcador (tarefa, item ou numerado) e o resto da linha.
const CONTINUABLE_ITEM = /^(\s*)(?:([-*+]) \[[ xX]\] |([-*+]) |(\d+)([.)]) )/;

// Cursor dentro de um bloco de código (```), onde "- " e "1. " são texto e não lista.
function insideCodeBlock(value, position) {
    const fences = value.slice(0, position).match(/^\s*(```|~~~)/gm);
    return fences ? fences.length % 2 === 1 : false;
}

// Enter numa linha de lista: abre o próximo item com o mesmo marcador ("- [ ] " para tarefa, número seguinte para
// lista numerada) e leva o texto depois do cursor para ele. Num item vazio, apaga o marcador e encerra a lista.
// Devolve null quando o Enter deve ser o comum (sem lista, seleção, cursor no marcador, bloco de código).
export function continueList({ value, selectionStart: s, selectionEnd: e }) {
    if (s !== e || insideCodeBlock(value, s)) return null;

    const lineStart = value.lastIndexOf("\n", s - 1) + 1;
    let lineEnd = value.indexOf("\n", s);
    if (lineEnd === -1) lineEnd = value.length;
    const line = value.slice(lineStart, lineEnd);

    const match = line.match(CONTINUABLE_ITEM);
    if (!match || s - lineStart < match[0].length) return null;

    const [marker, indent, taskBullet, bullet, number, delimiter] = match;

    if (line.slice(marker.length).trim() === "") {
        return { start: lineStart, end: lineEnd, text: "", selectionStart: lineStart, selectionEnd: lineStart };
    }

    let next;
    if (taskBullet) next = `${taskBullet} [ ] `;
    else if (bullet) next = `${bullet} `;
    else next = `${Number(number) + 1}${delimiter} `;

    // Espaços logo depois do cursor não vão para o começo do novo item.
    const end = s + value.slice(s, lineEnd).match(/^[ \t]*/)[0].length;
    const text = `\n${indent}${next}`;
    const caret = s + text.length;
    return { start: s, end, text, selectionStart: caret, selectionEnd: caret };
}

// Aplica a edição a uma string (usado nos testes e como alternativa quando o navegador não suporta insertText).
export function applyEdit(value, edit) {
    return value.slice(0, edit.start) + edit.text + value.slice(edit.end);
}
