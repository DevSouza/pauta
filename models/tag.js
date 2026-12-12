import database from "infra/database.js";
import { NotFoundError, ValidationError } from "infra/errors.js";
import { isUuid } from "infra/validation.js";
import { CUSTOM_COLOR_REGEX, TAG_COLORS } from "lib/tagColors.js";
import authorization, { ROLES } from "models/authorization.js";

// Tags do grupo. Listar: qualquer membro. Cadastrar, editar e excluir: Administrador (grupo não arquivado).

export const NAME_MAX_LENGTH = 30;
export const MAX_TAGS_PER_GROUP = 100;
export const MAX_TAGS_PER_DISCUSSION = 10;

function tagNotFound() {
    return new NotFoundError({ message: "Tag não encontrada.", action: "Ela pode ter sido excluída. Atualize a página." });
}

function validateName(name) {
    const trimmed = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
    if (!trimmed) throw new ValidationError({ message: "Informe o nome da tag.", action: "Use um nome curto, como “financeiro”." });
    if (trimmed.length > NAME_MAX_LENGTH) {
        throw new ValidationError({ message: `A tag pode ter no máximo ${NAME_MAX_LENGTH} caracteres.`, action: "Encurte o nome." });
    }
    return trimmed;
}

function validateColor(color) {
    if (typeof color === "string" && CUSTOM_COLOR_REGEX.test(color)) return color.toLowerCase();
    if (!Object.hasOwn(TAG_COLORS, color)) {
        const names = Object.keys(TAG_COLORS).join(", ");
        throw new ValidationError({ message: "Cor inválida.", action: `Use uma destas: ${names}; ou um valor como #1a2b3c.` });
    }
    return color;
}

function duplicated(error) {
    if (!database.isUniqueViolation(error, "tags_group_name_unique")) return error;
    return new ValidationError({ message: "Já existe uma tag com esse nome no grupo.", action: "Escolha outro nome." });
}

const COLUMNS = "id, name, color";

async function listByGroup(viewerId, groupId) {
    await authorization.requireGroupAccess(viewerId, groupId, { allowArchived: true });
    const result = await database.query({
        text: `SELECT ${COLUMNS} FROM tags WHERE group_id = $1 ORDER BY lower(name);`,
        values: [groupId],
    });
    return result.rows;
}

async function create(viewerId, groupId, input = {}) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { minRole: ROLES.ADMIN });
    const name = validateName(input.name);
    const color = validateColor(input.color ?? "gray");

    const count = await database.query({ text: "SELECT count(*)::int AS n FROM tags WHERE group_id = $1;", values: [group.id] });
    if (count.rows[0].n >= MAX_TAGS_PER_GROUP) {
        throw new ValidationError({ message: `O grupo já tem ${MAX_TAGS_PER_GROUP} tags.`, action: "Exclua uma tag antes de criar outra." });
    }

    try {
        const result = await database.query({
            text: `INSERT INTO tags (group_id, name, color) VALUES ($1, $2, $3) RETURNING ${COLUMNS};`,
            values: [group.id, name, color],
        });
        return result.rows[0];
    } catch (error) {
        throw duplicated(error);
    }
}

async function update(viewerId, groupId, tagId, input = {}) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { minRole: ROLES.ADMIN });
    if (!isUuid(tagId)) throw tagNotFound();
    const name = input.name === undefined ? null : validateName(input.name);
    const color = input.color === undefined ? null : validateColor(input.color);

    let result;
    try {
        result = await database.query({
            text: `UPDATE tags SET name = COALESCE($3, name), color = COALESCE($4, color) WHERE id = $1 AND group_id = $2 RETURNING ${COLUMNS};`,
            values: [tagId, group.id, name, color],
        });
    } catch (error) {
        throw duplicated(error);
    }
    if (result.rowCount === 0) throw tagNotFound();
    return result.rows[0];
}

async function remove(viewerId, groupId, tagId) {
    const { group } = await authorization.requireGroupAccess(viewerId, groupId, { minRole: ROLES.ADMIN });
    if (!isUuid(tagId)) throw tagNotFound();
    const result = await database.query({ text: "DELETE FROM tags WHERE id = $1 AND group_id = $2;", values: [tagId, group.id] });
    if (result.rowCount === 0) throw tagNotFound();
}

// Lista de tags enviada pela API para uma discussão. `undefined`/`null` = [].
function parseIds(value) {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || !value.every((id) => typeof id === "string")) {
        throw new ValidationError({ message: "Lista de tags inválida.", action: "Envie `tag_ids` como uma lista de ids (ou vazia)." });
    }
    const ids = [...new Set(value)];
    if (ids.length > MAX_TAGS_PER_DISCUSSION) {
        throw new ValidationError({
            message: `Uma discussão pode ter no máximo ${MAX_TAGS_PER_DISCUSSION} tags.`,
            action: "Remova uma tag antes de adicionar outra.",
        });
    }
    return ids;
}

// Grava a lista completa de tags de uma discussão, dentro da transação do chamador. Só tags do próprio grupo.
async function setForPost(client, { groupId, postId, tagIds }) {
    if (tagIds.length > 0) {
        const found = tagIds.every(isUuid)
            ? await client.query({ text: "SELECT id FROM tags WHERE group_id = $1 AND id = ANY($2::uuid[]) FOR SHARE;", values: [groupId, tagIds] })
            : { rowCount: 0 };
        if (found.rowCount !== tagIds.length) {
            throw new ValidationError({ message: "Há tags que não existem neste grupo.", action: "Atualize a página e escolha de novo." });
        }
    }
    await client.query({ text: "DELETE FROM post_tags WHERE post_id = $1 AND NOT (tag_id = ANY($2::uuid[]));", values: [postId, tagIds] });
    if (tagIds.length > 0) {
        await client.query({
            text: "INSERT INTO post_tags (post_id, tag_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING;",
            values: [postId, tagIds],
        });
    }
}

const tag = { listByGroup, create, update, remove, parseIds, setForPost };

export default tag;
