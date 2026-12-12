// Histórico da discussão: eventos que aparecem na linha do tempo junto com os comentários.
// Por enquanto, fechamento e reabertura (quem fez e quando). `post_id` é sempre a discussão (posts com parent_id NULL).
export const up = (pgm) => {
    pgm.createTable("post_events", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        actor_id: { type: "uuid", notNull: true, references: "users" },
        type: { type: "varchar(20)", notNull: true },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.addConstraint("post_events", "post_events_type_check", { check: "type IN ('closed', 'reopened')" });
    pgm.createIndex("post_events", ["post_id", "created_at"]);

    // Discussões que já estavam fechadas ganham o evento do fechamento atual (quem e quando já estão em posts).
    pgm.sql(`
        INSERT INTO post_events (post_id, actor_id, type, created_at)
        SELECT id, closed_by, 'closed', closed_at
        FROM posts
        WHERE parent_id IS NULL AND status = 'closed' AND closed_by IS NOT NULL;
    `);
};

export const down = false;
