import database from "infra/database.js";
import { extractMentionNames, MENTION_REGEX, replaceOutsideCode } from "lib/markdownText.js";

// Menções de usuário. No banco o Markdown guarda `<@id-do-usuário>`; na API e na tela aparece `@username` atual.
// Trocar o username não quebra nada, e um username liberado e pego por outra pessoa não herda menções antigas.
//
// Só usuários que têm (ou já tiveram) participação no grupo viram token e são traduzidos de volta: um id escrito à
// mão de alguém de fora não revela o nome de ninguém.

const TOKEN_REGEX = /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;
const REMOVED = "@usuario-removido";

// Antes de gravar: `@username` de alguém do grupo vira `<@id>`. Quem não é do grupo continua texto comum, e um nome
// que já era texto comum na versão anterior continua assim (a pessoa pode ter entrado no grupo depois).
async function encode(groupId, content, previousContent = "") {
    const plainBefore = extractMentionNames(previousContent.replace(TOKEN_REGEX, ""));
    const usernames = [...extractMentionNames(content)].filter((name) => !plainBefore.has(name));
    if (usernames.length === 0) return content;

    const result = await database.query({
        text: `
            SELECT u.id, lower(u.username) AS username
            FROM users u
            JOIN memberships m ON m.user_id = u.id AND m.group_id = $1
            WHERE lower(u.username) = ANY($2::text[]) AND u.anonymized_at IS NULL;
        `,
        values: [groupId, usernames],
    });
    const ids = new Map(result.rows.map((row) => [row.username, row.id]));
    return replaceOutsideCode(content, (text) =>
        text.replace(MENTION_REGEX, (whole, username) => {
            const id = ids.get(username.toLowerCase());
            return id ? `<@${id}>` : whole;
        }),
    );
}

// Ao ler: recebe vários textos do mesmo grupo (uma consulta) e devolve, para cada um, `content` com `<@id>` trocado
// pelo username atual e `mentions` com esses usernames — só eles são destacados na tela.
async function decodeMany(groupId, contents) {
    const ids = new Set();
    for (const content of contents) {
        for (const match of (content ?? "").matchAll(TOKEN_REGEX)) ids.add(match[1]);
    }

    let names = new Map();
    if (ids.size > 0) {
        const result = await database.query({
            text: `
                SELECT u.id, u.username, u.anonymized_at
                FROM users u
                JOIN memberships m ON m.user_id = u.id AND m.group_id = $1
                WHERE u.id = ANY($2::uuid[]);
            `,
            values: [groupId, [...ids]],
        });
        names = new Map(result.rows.filter((row) => !row.anonymized_at && row.username).map((row) => [row.id, row.username]));
    }

    return contents.map((content) => {
        const mentions = new Set();
        const decoded = content?.replace(TOKEN_REGEX, (whole, id) => {
            const username = names.get(id);
            if (!username) return REMOVED;
            mentions.add(username);
            return `@${username}`;
        });
        return { content: decoded ?? content, mentions: [...mentions] };
    });
}

async function decode(groupId, content) {
    return (await decodeMany(groupId, [content]))[0];
}

const mention = { encode, decode, decodeMany };

export default mention;
