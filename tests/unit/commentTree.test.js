import { buildCommentTree, buildTimeline, countReplies } from "components/discussions/commentTree";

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

describe("buildTimeline", () => {
    const at = (minute) => `2026-12-12T10:${String(minute).padStart(2, "0")}:00.000Z`;

    test("intercala comentários de primeiro nível e eventos pela data", () => {
        const comments = [
            item("a", DISCUSSION, { created_at: at(1) }),
            item("a1", "a", { created_at: at(5) }),
            item("b", DISCUSSION, { created_at: at(4) }),
        ];
        const events = [
            { id: "fechou", type: "closed", created_at: at(2) },
            { id: "reabriu", type: "reopened", created_at: at(3) },
        ];

        const timeline = buildTimeline(buildCommentTree(comments, DISCUSSION), events);
        expect(timeline.map((entry) => (entry.kind === "comment" ? entry.node.comment.id : entry.event.id))).toEqual(["a", "fechou", "reabriu", "b"]);
        // A resposta continua pendurada no comentário, não vira item solto da linha do tempo.
        expect(timeline[0].node.children.map((child) => child.comment.id)).toEqual(["a1"]);
    });

    test("no empate de horário, o comentário vem antes do evento", () => {
        const timeline = buildTimeline(buildCommentTree([item("a", DISCUSSION, { created_at: at(1) })], DISCUSSION), [
            { id: "fechou", type: "closed", created_at: at(1) },
        ]);
        expect(timeline.map((entry) => entry.kind)).toEqual(["comment", "event"]);
    });

    test("só eventos, ou nada", () => {
        expect(buildTimeline([], [{ id: "e", type: "closed", created_at: at(1) }]).map((entry) => entry.kind)).toEqual(["event"]);
        expect(buildTimeline()).toEqual([]);
    });
});
