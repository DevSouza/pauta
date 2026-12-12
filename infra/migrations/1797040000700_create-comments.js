// Comentários em uma discussão (Markdown). parent_id fica reservado para respostas em thread (depois do MVP).
export const up = (pgm) => {
    pgm.createTable("comments", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        discussion_id: { type: "uuid", notNull: true, references: "discussions", onDelete: "CASCADE" },
        author_id: { type: "uuid", notNull: true, references: "users" },
        parent_id: { type: "uuid", references: "comments", onDelete: "CASCADE" },
        content_md: { type: "text", notNull: true },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        deleted_at: { type: "timestamptz" },
    });

    pgm.addConstraint("comments", "comments_content_not_blank_check", { check: "length(btrim(content_md)) > 0" });

    pgm.createIndex("comments", ["discussion_id", "created_at"]);
};

export const down = false;
