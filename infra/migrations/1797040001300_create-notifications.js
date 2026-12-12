// Notificações do usuário. Por enquanto só menção (`@username`) em discussão ou comentário.
export const up = (pgm) => {
    pgm.createTable("notifications", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        actor_id: { type: "uuid", notNull: true, references: "users" },
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        type: { type: "varchar(20)", notNull: true, default: "mention" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        read_at: { type: "timestamptz" },
    });
    pgm.addConstraint("notifications", "notifications_type_check", { check: "type IN ('mention')" });
    // Uma por pessoa e publicação: editar o texto não repete o aviso.
    pgm.addConstraint("notifications", "notifications_user_post_unique", { unique: ["user_id", "post_id", "type"] });
    pgm.createIndex("notifications", ["user_id", "created_at"]);
};

export const down = false;
