// Discussões (= publicação = tarefa): Markdown, status aberta/fechada e responsável opcional.
export const up = (pgm) => {
    pgm.createTable("discussions", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        group_id: { type: "uuid", notNull: true, references: "groups", onDelete: "CASCADE" },
        // Número sequencial dentro do grupo (#42), vindo de groups.last_discussion_number.
        number: { type: "integer", notNull: true },
        author_id: { type: "uuid", notNull: true, references: "users" },
        assignee_id: { type: "uuid", references: "users" },
        title: { type: "varchar(200)", notNull: true },
        content_md: { type: "text", notNull: true, default: "" },
        status: { type: "varchar(10)", notNull: true, default: "open" },
        closed_at: { type: "timestamptz" },
        closed_by: { type: "uuid", references: "users" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        deleted_at: { type: "timestamptz" },
    });

    pgm.addConstraint("discussions", "discussions_number_unique", { unique: ["group_id", "number"] });
    pgm.addConstraint("discussions", "discussions_status_check", { check: "status IN ('open', 'closed')" });
    pgm.addConstraint("discussions", "discussions_closed_consistency_check", {
        check: "(status = 'open' AND closed_at IS NULL AND closed_by IS NULL) OR (status = 'closed' AND closed_at IS NOT NULL)",
    });
    pgm.addConstraint("discussions", "discussions_title_not_blank_check", { check: "length(btrim(title)) > 0" });

    // Busca por texto (título pesa mais que o conteúdo), em português.
    pgm.sql(`
        ALTER TABLE discussions ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
            setweight(to_tsvector('portuguese', coalesce(title, '')), 'A') ||
            setweight(to_tsvector('portuguese', coalesce(content_md, '')), 'B')
        ) STORED;
    `);
    pgm.sql("CREATE INDEX discussions_search_idx ON discussions USING gin (search_vector);");

    pgm.sql("CREATE INDEX discussions_group_listing_idx ON discussions (group_id, status, updated_at DESC) WHERE deleted_at IS NULL;");
    pgm.sql("CREATE INDEX discussions_assignee_idx ON discussions (assignee_id) WHERE assignee_id IS NOT NULL;");
};

export const down = false;
