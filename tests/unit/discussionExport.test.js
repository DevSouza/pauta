import { discussionMetadata, discussionToMarkdown, exportFileName } from "lib/discussionExport";

const user = (name, username) => ({ id: username, name, username });
const discussion = {
    id: "d1",
    number: 7,
    title: "Definir o prazo",
    status: "open",
    author: user("Ana", "ana"),
    created_at: "2026-01-02T10:00:00Z",
    content_md: "Precisamos decidir.\n\n- [ ] item",
    assignees: [user("Bia", "bia")],
    tags: [{ id: "t", name: "backend" }],
    start_date: "2026-02-01",
    end_date: null,
    revisions_count: 3,
    edited_at: "2026-01-02T12:00:00Z",
};

describe("discussionToMarkdown", () => {
    test("título, metadados e descrição", () => {
        const md = discussionToMarkdown(discussion, []);
        expect(md).toContain("# Definir o prazo (#7)");
        expect(md).toContain("- **Status:** Aberta");
        expect(md).toContain("- **Atribuídos:** Bia (@bia)");
        expect(md).toContain("- **Tags:** backend");
        expect(md).toMatch(/- \*\*Versão:\*\* 3 \(editada em /);
        expect(md).toContain("- **Período:** início em 01/02/2026");
        expect(md).toContain("Precisamos decidir.");
        expect(md).not.toContain("## Comentários");
    });

    test("comentários com respostas em citações e excluídos marcados", () => {
        const comments = [
            { id: "a", parent_id: "d1", author: user("Bia", "bia"), created_at: "2026-01-03T10:00:00Z", content_md: "Concordo", deleted: false },
            { id: "b", parent_id: "a", author: user("Ana", "ana"), created_at: "2026-01-04T10:00:00Z", content_md: "Fechado", deleted: false },
            { id: "c", parent_id: "d1", created_at: "2026-01-05T10:00:00Z", deleted: true },
        ];
        const md = discussionToMarkdown(discussion, comments);
        expect(md).toContain("## Comentários");
        expect(md).toContain("**Bia (@bia)**");
        expect(md).toContain("> **Ana (@ana)**");
        expect(md).toContain("> Fechado");
        expect(md).toContain("_Comentário excluído._");
    });
});

describe("metadados do arquivo", () => {
    test("discussionMetadata: datas em ISO e versão", () => {
        expect(discussionMetadata(discussion)).toEqual({
            title: "Definir o prazo",
            number: 7,
            author: "Ana (@ana)",
            status: "Aberta",
            createdAt: "2026-01-02T10:00:00.000Z",
            editedAt: "2026-01-02T12:00:00.000Z",
            version: 3,
        });
        expect(discussionMetadata({ ...discussion, edited_at: null, revisions_count: 0 })).toMatchObject({ editedAt: null, version: null });
    });

    test("versionLine: false tira a linha Versão da lista", () => {
        expect(discussionToMarkdown(discussion, [])).toContain("**Versão:** 3");
        expect(discussionToMarkdown(discussion, [], { versionLine: false })).not.toContain("Versão");
    });

    test("createdLine: false tira a linha Criada em da lista", () => {
        expect(discussionToMarkdown(discussion, [])).toContain("**Criada em:**");
        expect(discussionToMarkdown(discussion, [], { createdLine: false })).not.toContain("Criada em");
    });

    test("cabeçalho YAML só quando pedido, com título entre aspas", () => {
        expect(discussionToMarkdown(discussion, [])).toMatch(/^# Definir/);
        const md = discussionToMarkdown({ ...discussion, title: 'Prazo: "final"' }, [], { frontMatter: true });
        expect(md.startsWith("---\n")).toBe(true);
        expect(md).toContain('titulo: "Prazo: \\"final\\""');
        expect(md).toContain("numero: 7");
        expect(md).toContain("criada_em: 2026-01-02T10:00:00.000Z");
        expect(md).toContain("editada_em: 2026-01-02T12:00:00.000Z");
        expect(md).toContain("versao: 3\n---\n\n# ");
    });

    test("sem edição, o cabeçalho não tem editada_em nem versao", () => {
        const md = discussionToMarkdown({ ...discussion, edited_at: null, revisions_count: 0 }, [], { frontMatter: true });
        expect(md).not.toContain("editada_em");
        expect(md).not.toContain("versao");
    });
});

describe("exportFileName", () => {
    test("número e título sem acentos", () => {
        expect(exportFileName(discussion)).toBe("7-definir-o-prazo.md");
        expect(exportFileName({ number: 3, title: "Ação! Já?" })).toBe("3-acao-ja.md");
        expect(exportFileName({ number: 4, title: "???" })).toBe("4.md");
    });
});
