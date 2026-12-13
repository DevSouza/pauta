import database from "infra/database.js";
import authorization from "models/authorization.js";

// Dados para o auto-complete do editor e para mostrar menções (@usuário) e referências (#12) no texto.

const SUGGESTIONS = 8;
const MAX_NUMBERS = 100;

// { members: [{ id, username, name }], discussions: [{ id, number, title, status }] }
// - `numbers`: "1,2,3" → exatamente essas discussões (para desenhar as referências de um texto).
// - `q`: começo do número ou pedaço do título (auto-complete do "#"). Sem os dois: as mais recentes.
async function list(viewerId, groupId, { numbers, q } = {}) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { allowArchived: true });

    const members = await database.query({
        text: `
            SELECT u.id, u.username, u.name
            FROM memberships m
            JOIN users u ON u.id = m.user_id
            WHERE m.group_id = $1 AND m.left_at IS NULL AND m.suspended_at IS NULL AND u.deleted_at IS NULL
            ORDER BY lower(u.name), lower(u.username);
        `,
        values: [group.id],
    });

    const values = [group.id];
    let condition = "";
    let limit = SUGGESTIONS;
    if (typeof numbers === "string") {
        const wanted = numbers
            .split(",")
            .filter((value) => /^\d{1,9}$/.test(value))
            .slice(0, MAX_NUMBERS)
            .map(Number);
        values.push(wanted);
        condition = "AND d.number = ANY($2::int[])";
        limit = MAX_NUMBERS;
    } else if (typeof q === "string" && q.trim()) {
        const term = q
            .trim()
            .slice(0, 100)
            .replace(/[\\%_]/g, (char) => `\\${char}`);
        values.push(`${term}%`, `%${term}%`);
        condition = "AND (d.number::text LIKE $2 OR d.title ILIKE $3)";
    }

    const discussions = await database.query({
        text: `
            SELECT d.id, d.number, d.title, d.status
            FROM posts d
            WHERE d.group_id = $1 AND d.parent_id IS NULL AND d.deleted_at IS NULL AND d.status <> 'draft' ${condition}
            ORDER BY d.updated_at DESC
            LIMIT ${limit};
        `,
        values,
    });

    return { members: members.rows, discussions: discussions.rows };
}

const reference = { list };

export default reference;
