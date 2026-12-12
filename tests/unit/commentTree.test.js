import { buildCommentTree, countReplies } from "components/discussions/commentTree";

const DISCUSSION = "d1";
const item = (id, parentId, extra = {}) => ({ id, parent_id: parentId, deleted: false, ...extra });
const shape = (nodes) => nodes.map((node) => [node.comment.id, shape(node.children)]);

describe("buildCommentTree", () => {
    test("comentários diretos na raiz e respostas aninhadas, em ordem cronológica", () => {
        const comments = [item("a", DISCUSSION), item("b", "a"), item("c", DISCUSSION), item("d", "b"), item("e", "a")];
        expect(shape(buildCommentTree(comments, DISCUSSION))).toEqual([
            [
                "a",
                [
                    ["b", [["d", []]]],
                    ["e", []],
                ],
            ],
            ["c", []],
        ]);
    });

    test("resposta cujo pai não veio na lista vai para a raiz em vez de sumir", () => {
        expect(shape(buildCommentTree([item("x", "sumiu")], DISCUSSION))).toEqual([["x", []]]);
    });

    test("lista vazia ou ausente", () => {
        expect(buildCommentTree([], DISCUSSION)).toEqual([]);
        expect(buildCommentTree(undefined, DISCUSSION)).toEqual([]);
    });
});

describe("countReplies", () => {
    test("conta respostas em todos os níveis, sem os excluídos", () => {
        const comments = [item("a", DISCUSSION), item("b", "a", { deleted: true }), item("c", "b"), item("d", "a")];
        const [root] = buildCommentTree(comments, DISCUSSION);
        expect(countReplies(root)).toBe(2);
    });
});
