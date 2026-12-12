// Citações "#12" válidas de cada post: só as que apontavam para uma discussão que existia quando o texto foi escrito.
// Assim, um "#5" escrito antes de a discussão 5 existir nunca vira link depois.
export const up = (pgm) => {
    pgm.createTable("post_references", {
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        number: { type: "integer", notNull: true },
    });
    pgm.addConstraint("post_references", "post_references_pkey", { primaryKey: ["post_id", "number"] });

    // Posts anteriores a esta tabela: vale a discussão criada antes do próprio post.
    pgm.sql(`
        INSERT INTO post_references (post_id, number)
        SELECT DISTINCT p.id, d.number
        FROM posts p
        CROSS JOIN LATERAL regexp_matches(p.content_md, '(?:^|[^[:alnum:]_&#/\\\\])#([0-9]{1,9})(?![[:alnum:]_])', 'g') AS m
        JOIN posts d ON d.group_id = p.group_id AND d.parent_id IS NULL AND d.number = m[1]::int AND d.created_at <= p.created_at;
    `);
};

export const down = false;
