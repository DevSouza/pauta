// Histórico de versões de discussões e comentários (tabela `posts`). Cada linha é uma versão completa: a original
// (gravada na criação) e uma nova a cada edição que muda o texto ou o título. A versão atual é a mais recente; o post
// conta como "editado" quando tem mais de uma versão.
export const up = (pgm) => {
    pgm.createTable("post_revisions", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        editor_id: { type: "uuid", notNull: true, references: "users" },
        // Só discussões têm título; em comentários fica NULL.
        title: { type: "varchar(200)" },
        content_md: { type: "text", notNull: true },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.createIndex("post_revisions", ["post_id", "created_at"]);

    // Posts que já existiam ganham a versão atual como "original" (o histórico anterior a esta tabela não existe).
    pgm.sql(`
        INSERT INTO post_revisions (post_id, editor_id, title, content_md, created_at)
        SELECT id, author_id, title, content_md, created_at
        FROM posts;
    `);
};

export const down = false;
