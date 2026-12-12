// Plugin remark: transforma "#12" (discussão existente) e "@usuario" (membro) em links, que o MarkdownView desenha.
// Só mexe em nós de texto: código e links já escritos ficam como estão.
import { MENTION_REGEX, REFERENCE_REGEX } from "lib/markdownText";

export const MENTION_PREFIX = "#mencao-";

export default function remarkReferences({ discussionHrefs = new Map(), usernames = new Set() } = {}) {
    function split(value) {
        const found = [];
        for (const match of value.matchAll(REFERENCE_REGEX)) {
            const url = discussionHrefs.get(Number(match[1]));
            if (url) found.push({ index: match.index, text: match[0], url });
        }
        for (const match of value.matchAll(MENTION_REGEX)) {
            const username = match[1].toLowerCase();
            if (usernames.has(username)) found.push({ index: match.index, text: match[0], url: `${MENTION_PREFIX}${username}` });
        }
        if (found.length === 0) return null;

        const nodes = [];
        let last = 0;
        for (const item of found.sort((a, b) => a.index - b.index)) {
            if (item.index > last) nodes.push({ type: "text", value: value.slice(last, item.index) });
            nodes.push({ type: "link", url: item.url, children: [{ type: "text", value: item.text }] });
            last = item.index + item.text.length;
        }
        if (last < value.length) nodes.push({ type: "text", value: value.slice(last) });
        return nodes;
    }

    function walk(node) {
        if (!node.children || node.type === "link" || node.type === "linkReference") return;
        node.children = node.children.flatMap((child) => {
            if (child.type === "text") return split(child.value) ?? [child];
            walk(child);
            return [child];
        });
    }

    return (tree) => walk(tree);
}
