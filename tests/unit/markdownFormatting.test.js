import { applyEdit, applyFormat, continueList } from "components/markdown/markdownFormatting";
import { hintFor, shortcutAction, TOOLBAR_GROUPS } from "components/markdown/markdownShortcuts";

// Monta o estado a partir de um texto com a seleção marcada por "|": "a|b|c" seleciona "b"; "a|c" é só o cursor.
function stateOf(marked) {
    const first = marked.indexOf("|");
    const second = marked.indexOf("|", first + 1);
    const value = marked.replace(/\|/g, "");
    const selectionStart = first;
    const selectionEnd = second === -1 ? first : second - 1;
    return { value, selectionStart, selectionEnd };
}

// Aplica a ação e devolve o resultado no mesmo formato marcado, para os testes lerem fácil.
function format(action, marked) {
    const state = stateOf(marked);
    const edit = applyFormat(action, state);
    const value = applyEdit(state.value, edit);
    if (edit.selectionStart === edit.selectionEnd) {
        return `${value.slice(0, edit.selectionStart)}|${value.slice(edit.selectionStart)}`;
    }
    return `${value.slice(0, edit.selectionStart)}|${value.slice(edit.selectionStart, edit.selectionEnd)}|${value.slice(edit.selectionEnd)}`;
}

describe("negrito, itálico e código em linha", () => {
    test("envolve a seleção e mantém o texto selecionado", () => {
        expect(format("bold", "um |texto| aqui")).toBe("um **|texto|** aqui");
        expect(format("italic", "um |texto| aqui")).toBe("um _|texto|_ aqui");
        expect(format("code", "rode |npm test| agora")).toBe("rode `|npm test|` agora");
    });

    test("sem seleção, insere os marcadores com o cursor no meio", () => {
        expect(format("bold", "antes |depois")).toBe("antes **|**depois");
    });

    test("espaços nas pontas da seleção ficam fora dos marcadores", () => {
        expect(format("bold", "um| texto |aqui")).toBe("um **|texto|** aqui");
    });

    test("aplicar de novo remove a formatação", () => {
        expect(format("bold", "um **|texto|** aqui")).toBe("um |texto| aqui");
        expect(format("bold", "um |**texto**| aqui")).toBe("um |texto| aqui");
        expect(format("italic", "_|texto|_")).toBe("|texto|");
    });

    test("código com várias linhas vira bloco cercado", () => {
        expect(format("code", "|linha 1\nlinha 2|")).toBe("```\n|linha 1\nlinha 2|\n```");
    });
});

describe("link", () => {
    test("texto selecionado vira o texto do link e 'url' fica selecionado", () => {
        expect(format("link", "veja |a proposta|.")).toBe("veja [a proposta](|url|).");
    });

    test("endereço selecionado vira o destino e o cursor vai para o texto", () => {
        expect(format("link", "|https://pauta.app|")).toBe("[|](https://pauta.app)");
    });

    test("sem seleção, cursor dentro dos colchetes", () => {
        expect(format("link", "veja |")).toBe("veja [|](url)");
    });
});

describe("prefixos de linha", () => {
    test("título, citação e listas numa linha com o cursor", () => {
        expect(format("heading", "Contexto|")).toBe("### Contexto|");
        expect(format("quote", "|frase")).toBe("> |frase");
        expect(format("bulletList", "|")).toBe("- |");
        expect(format("numberedList", "|")).toBe("1. |");
        expect(format("taskList", "|")).toBe("- [ ] |");
    });

    test("várias linhas: aplica em cada uma e numera em sequência, pulando linhas em branco", () => {
        expect(format("numberedList", "|um\ndois\n\ntrês|")).toBe("|1. um\n2. dois\n\n3. três|");
        expect(format("quote", "|um\ndois|")).toBe("|> um\n> dois|");
    });

    test("aplicar de novo remove o prefixo", () => {
        expect(format("bulletList", "|- um\n- dois|")).toBe("|um\ndois|");
        expect(format("heading", "### Título|")).toBe("Título|");
        expect(format("taskList", "|- [ ] um\n- [x] dois|")).toBe("|um\ndois|");
    });

    test("trocar o tipo de lista substitui o marcador em vez de empilhar", () => {
        expect(format("numberedList", "|- um\n- dois|")).toBe("|1. um\n2. dois|");
        expect(format("taskList", "|1. um|")).toBe("|- [ ] um|");
        expect(format("bulletList", "|- [ ] um|")).toBe("|- um|");
    });

    test("só altera as linhas tocadas pela seleção", () => {
        expect(format("bulletList", "fora\n|dentro|\nfora")).toBe("fora\n|- dentro|\nfora");
        expect(format("quote", "fora\n|a\nb\n|fora")).toBe("fora\n|> a\n> b|\nfora");
    });
});

// Enter no estado marcado: devolve o resultado marcado, ou null quando o Enter deve ser o comum.
function enter(marked) {
    const state = stateOf(marked);
    const edit = continueList(state);
    if (!edit) return null;
    const value = applyEdit(state.value, edit);
    return `${value.slice(0, edit.selectionStart)}|${value.slice(edit.selectionStart)}`;
}

describe("Enter continua a lista", () => {
    test("repete o marcador de item e de tarefa", () => {
        expect(enter("- um|")).toBe("- um\n- |");
        expect(enter("* um|")).toBe("* um\n* |");
        expect(enter("- [ ] comprar pão|")).toBe("- [ ] comprar pão\n- [ ] |");
        expect(enter("- [x] feito|")).toBe("- [x] feito\n- [ ] |");
    });

    test("numera o próximo item", () => {
        expect(enter("1. um|")).toBe("1. um\n2. |");
        expect(enter("9) nove|")).toBe("9) nove\n10) |");
    });

    test("mantém a indentação e leva o texto depois do cursor", () => {
        expect(enter("- a\n  - b|\nfim")).toBe("- a\n  - b\n  - |\nfim");
        expect(enter("- um| dois")).toBe("- um\n- |dois");
    });

    test("item vazio encerra a lista", () => {
        expect(enter("- um\n- |")).toBe("- um\n|");
        expect(enter("- um\n- [ ] |")).toBe("- um\n|");
        expect(enter("1. um\n2. |\nfim")).toBe("1. um\n|\nfim");
    });

    test("Enter comum fora de lista, com seleção, no marcador ou em bloco de código", () => {
        expect(enter("texto|")).toBeNull();
        expect(enter("- |um|")).toBeNull();
        expect(enter("|- um")).toBeNull();
        expect(enter("```\n- um|")).toBeNull();
        expect(enter("```\ncódigo\n```\n- um|")).toBe("```\ncódigo\n```\n- um\n- |");
    });
});

describe("diagrama Mermaid", () => {
    test("insere o bloco com um exemplo selecionado para ser substituído", () => {
        expect(format("mermaid", "|")).toBe("```mermaid\n|flowchart LR\n    A[Início] --> B[Fim]|\n```");
    });

    test("separa o bloco do texto ao redor com linhas em branco", () => {
        expect(format("mermaid", "Fluxo:|\nFim")).toBe("Fluxo:\n\n```mermaid\n|flowchart LR\n    A[Início] --> B[Fim]|\n```\n\nFim");
    });

    test("texto selecionado vira o corpo do diagrama", () => {
        expect(format("mermaid", "|graph TD; A-->B|")).toBe("```mermaid\n|graph TD; A-->B|\n```");
    });
});

describe("atalhos e tooltips", () => {
    const key = (props) => ({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, key: "", code: "", ...props });

    test("tooltip mostra atalho e nome no formato pedido", () => {
        const bold = TOOLBAR_GROUPS.flat().find((b) => b.action === "bold");
        const bullet = TOOLBAR_GROUPS.flat().find((b) => b.action === "bulletList");
        const heading = TOOLBAR_GROUPS.flat().find((b) => b.action === "heading");
        expect(hintFor(bold, false)).toBe("CTRL + B | Negrito");
        expect(hintFor(bold, true)).toBe("⌘ + B | Negrito");
        expect(hintFor(bullet, false)).toBe("CTRL + SHIFT + 8 | Lista");
        expect(hintFor(heading, false)).toBe("Título");
    });

    test("reconhece os atalhos pelo modificador da plataforma", () => {
        expect(shortcutAction(key({ ctrlKey: true, key: "b" }), false)).toBe("bold");
        expect(shortcutAction(key({ ctrlKey: true, key: "B" }), false)).toBe("bold");
        expect(shortcutAction(key({ metaKey: true, key: "i" }), true)).toBe("italic");
        expect(shortcutAction(key({ ctrlKey: true, key: "k" }), false)).toBe("link");
        expect(shortcutAction(key({ ctrlKey: true, key: "e" }), false)).toBe("code");
    });

    test("atalhos com Shift usam a tecla física (funcionam no teclado ABNT2)", () => {
        expect(shortcutAction(key({ ctrlKey: true, shiftKey: true, key: "*", code: "Digit8" }), false)).toBe("bulletList");
        expect(shortcutAction(key({ ctrlKey: true, shiftKey: true, key: "&", code: "Digit7" }), false)).toBe("numberedList");
        expect(shortcutAction(key({ ctrlKey: true, shiftKey: true, key: ">", code: "Period" }), false)).toBe("quote");
    });

    test("ignora AltGr (Ctrl+Alt), modificador errado e teclas sem atalho", () => {
        expect(shortcutAction(key({ ctrlKey: true, altKey: true, key: "b" }), false)).toBeNull();
        expect(shortcutAction(key({ metaKey: true, key: "b" }), false)).toBeNull();
        expect(shortcutAction(key({ ctrlKey: true, key: "b" }), true)).toBeNull();
        expect(shortcutAction(key({ ctrlKey: true, key: "z" }), false)).toBeNull();
        expect(shortcutAction(key({ ctrlKey: true, shiftKey: true, key: "b" }), false)).toBeNull();
    });
});
