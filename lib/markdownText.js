// Utilitários para procurar menções (@usuário) e referências (#12) no texto Markdown sem tocar em código: blocos
// ``` / ~~~ e trechos entre crases ficam de fora. Puro (sem banco nem React), usado no servidor e na tela.

const CODE_SEGMENT = /(^[ \t]{0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}\2[`~]*[ \t]*$|(?![\s\S]))|(`+)(?:[^`]|(?!\3)`)+?\3)/gm;

// Aplica `replace(texto)` só nos trechos fora de código.
export function replaceOutsideCode(content, replace) {
    let result = "";
    let last = 0;
    for (const match of content.matchAll(CODE_SEGMENT)) {
        result += replace(content.slice(last, match.index)) + match[0];
        last = match.index + match[0].length;
    }
    return result + replace(content.slice(last));
}

// "@nome" que não faz parte de e-mail ou de outra palavra.
export const MENTION_REGEX = /(?<![\p{L}\p{N}_.@/\\-])@([A-Za-z0-9_]{3,30})(?![A-Za-z0-9_])/gu;

// "#12" que não faz parte de palavra, URL (/pagina#12) ou outro "#".
export const REFERENCE_REGEX = /(?<![\p{L}\p{N}_&#/\\])#(\d{1,9})(?![\p{L}\p{N}_])/gu;

// Para exibir: o Markdown consome a barra de "\\@nome" e "\\#12" antes de o texto chegar ao plugin que cria os links.
// A barra é trocada por um caractere invisível depois do sinal, que impede a marcação.
export function neutralizeEscapes(content) {
    return replaceOutsideCode(content, (text) => text.replace(/(?<!\\)\\([@#])(?=[A-Za-z0-9_])/g, "$1\u2060"));
}

// Nomes escritos como "@nome" no texto (fora de código e sem barra), em minúsculas.
export function extractMentionNames(content = "") {
    const names = new Set();
    replaceOutsideCode(content, (text) => {
        for (const match of text.matchAll(MENTION_REGEX)) names.add(match[1].toLowerCase());
        return text;
    });
    return names;
}

export function extractReferenceNumbers(content = "") {
    const numbers = new Set();
    replaceOutsideCode(content, (text) => {
        for (const match of text.matchAll(REFERENCE_REGEX)) numbers.add(Number(match[1]));
        return text;
    });
    return [...numbers].sort((a, b) => a - b);
}

const TRIGGER = /(^|[\s([{"'])([@#])([\p{L}\p{N}_-]*)$/u;

// Gatilho imediatamente antes do cursor, ou null.
export function findTrigger(value, caret) {
    const match = value.slice(0, caret).match(TRIGGER);
    if (!match) return null;
    const [, , char, query] = match;
    const start = caret - query.length - 1;
    // "#" sozinho no começo da linha é um título em Markdown, não uma referência.
    if (char === "#" && !query && (start === 0 || value[start - 1] === "\n")) return null;
    return { char, query, start, end: caret };
}

// Item de tarefa: "- [ ] texto", também com "*", "+", número, recuo ou dentro de citação.
const TASK_LINE = /^((?:\s*>)*\s*(?:[-*+]|\d{1,9}[.)])\s+)\[[ xX]\]/;

// Marca ou desmarca a tarefa da linha `line` (começa em 1). Devolve o texto novo, ou null se a linha não for tarefa.
export function toggleTask(content, line, checked) {
    const lines = content.split("\n");
    const current = lines[line - 1];
    if (current === undefined || !TASK_LINE.test(current)) return null;
    lines[line - 1] = current.replace(TASK_LINE, (whole, prefix) => `${prefix}[${checked ? "x" : " "}]`);
    return lines.join("\n");
}

const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;

// Tarefas do texto ("- [ ]" e "- [x]"), fora de blocos de código: { total, done }.
export function countTasks(content = "") {
    let total = 0;
    let done = 0;
    let fence = null;
    for (const line of content.split("\n")) {
        const opening = line.match(FENCE);
        if (fence) {
            if (opening && opening[1][0] === fence[0] && opening[1].length >= fence.length) fence = null;
            continue;
        }
        if (opening) {
            fence = opening[1];
            continue;
        }
        const task = line.match(/^((?:\s*>)*\s*(?:[-*+]|\d{1,9}[.)])\s+)\[([ xX])\](?=\s|$)/);
        if (!task) continue;
        total += 1;
        if (task[2] !== " ") done += 1;
    }
    return { total, done };
}
