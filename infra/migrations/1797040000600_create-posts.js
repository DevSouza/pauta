// Discussões e comentários numa tabela só: `posts`.
//
// - parent_id NULL       → discussão (= publicação = tarefa): título, número #N no grupo e status aberta/fechada;
//   as pessoas atribuídas ficam em post_assignees (migration 700).
// - parent_id preenchido → comentário. Responde à discussão (parent_id = id da discussão) ou a outro comentário
//   (parent_id = id do comentário), formando uma cadeia de respostas.
// - root_id              → sempre a discussão da thread (NULL na própria discussão). Lista a thread inteira numa
//   consulta, e é por ela que o comentário herda grupo e permissões.
export const up = (pgm) => {
    pgm.createTable("posts", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        group_id: { type: "uuid", notNull: true, references: "groups", onDelete: "CASCADE" },
        parent_id: { type: "uuid", references: "posts", onDelete: "CASCADE" },
        root_id: { type: "uuid", references: "posts", onDelete: "CASCADE" },
        author_id: { type: "uuid", notNull: true, references: "users" },
        // Só discussões: número sequencial dentro do grupo (#42), vindo de groups.last_discussion_number.
        number: { type: "integer" },
        title: { type: "varchar(200)" },
        content_md: { type: "text", notNull: true, default: "" },
        status: { type: "varchar(10)" },
        closed_at: { type: "timestamptz" },
        closed_by: { type: "uuid", references: "users" },
        // Só discussões: período previsto (opcional).
        start_date: { type: "date" },
        end_date: { type: "date" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        deleted_at: { type: "timestamptz" },
    });

    // Discussão tem os campos de discussão; comentário tem parent e root e nenhum campo de discussão.
    pgm.addConstraint("posts", "posts_kind_check", {
        check: `
            (parent_id IS NULL AND root_id IS NULL AND number IS NOT NULL AND title IS NOT NULL AND status IS NOT NULL)
            OR
            (parent_id IS NOT NULL AND root_id IS NOT NULL AND number IS NULL AND title IS NULL AND status IS NULL
             AND closed_at IS NULL AND closed_by IS NULL AND start_date IS NULL AND end_date IS NULL)
        `,
    });
    pgm.addConstraint("posts", "posts_not_own_parent_check", { check: "parent_id IS NULL OR parent_id <> id" });
    pgm.addConstraint("posts", "posts_dates_order_check", { check: "start_date IS NULL OR end_date IS NULL OR end_date >= start_date" });
    pgm.addConstraint("posts", "posts_status_check", { check: "status IS NULL OR status IN ('draft', 'open', 'closed')" });
    pgm.addConstraint("posts", "posts_closed_consistency_check", {
        check: "status IS NULL OR (status IN ('draft', 'open') AND closed_at IS NULL AND closed_by IS NULL) OR (status = 'closed' AND closed_at IS NOT NULL)",
    });
    pgm.addConstraint("posts", "posts_title_not_blank_check", { check: "title IS NULL OR length(btrim(title)) > 0" });
    pgm.addConstraint("posts", "posts_comment_content_not_blank_check", { check: "parent_id IS NULL OR length(btrim(content_md)) > 0" });

    // Busca por texto nas discussões (título pesa mais que o conteúdo), em português.
    pgm.sql(`
        ALTER TABLE posts ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
            setweight(to_tsvector('portuguese', coalesce(title, '')), 'A') ||
            setweight(to_tsvector('portuguese', coalesce(content_md, '')), 'B')
        ) STORED;
    `);

    // Índices de discussão são parciais (parent_id IS NULL): as consultas de discussão sempre filtram por isso.
    pgm.sql("CREATE UNIQUE INDEX posts_discussion_number_unique ON posts (group_id, number) WHERE parent_id IS NULL;");
    pgm.sql("CREATE INDEX posts_discussion_search_idx ON posts USING gin (search_vector) WHERE parent_id IS NULL;");
    pgm.sql("CREATE INDEX posts_discussion_listing_idx ON posts (group_id, status, updated_at DESC) WHERE parent_id IS NULL AND deleted_at IS NULL;");
    pgm.sql("CREATE INDEX posts_thread_idx ON posts (root_id, created_at) WHERE root_id IS NOT NULL;");
    pgm.sql("CREATE INDEX posts_parent_idx ON posts (parent_id) WHERE parent_id IS NOT NULL;");
};

export const down = false;
