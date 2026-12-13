import { extractReferenceNumbers } from "lib/markdownText.js";

// Citações "#12" de um post (tabela post_references). Só um número **novo** no texto é procurado: se a discussão não
// existe naquele momento, fica como texto, mesmo que ela seja criada depois ou o post seja editado. A exceção é `picked`:
// números que o autor escolheu na lista do "#" durante a edição, que são procurados mesmo já estando no texto.

// Colunas para os SELECTs de discussão e comentário.
export function REFERENCES_SQL(alias) {
    return `ARRAY(SELECT ref.number FROM post_references ref WHERE ref.post_id = ${alias}.id ORDER BY ref.number) AS reference_numbers`;
}

// `picked_references` vem do corpo da requisição: só entram números inteiros que cabem na coluna.
function parsePicked(value) {
    if (!Array.isArray(value)) return [];
    return value.filter((number) => Number.isInteger(number) && number > 0 && number <= 999999999);
}

// Atualiza as citações dentro da transação que grava o texto.
async function sync(client, { postId, groupId, content, previousContent = "", picked = [] }) {
    const current = extractReferenceNumbers(content);
    const previous = new Set(extractReferenceNumbers(previousContent));
    const added = current.filter((number) => !previous.has(number) || picked.includes(number));

    await client.query({ text: "DELETE FROM post_references WHERE post_id = $1 AND NOT (number = ANY($2::int[]));", values: [postId, current] });
    if (added.length > 0) {
        await client.query({
            text: `
                INSERT INTO post_references (post_id, number)
                SELECT $1, d.number FROM posts d
                WHERE d.group_id = $2 AND d.parent_id IS NULL AND d.deleted_at IS NULL AND d.status <> 'draft' AND d.number = ANY($3::int[])
                ON CONFLICT DO NOTHING;
            `,
            values: [postId, groupId, added],
        });
    }
}

const postReference = { sync, parsePicked, REFERENCES_SQL };

export default postReference;
