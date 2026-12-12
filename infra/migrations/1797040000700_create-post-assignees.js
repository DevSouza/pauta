// Pessoas atribuídas a uma discussão (várias por discussão, no máximo 10 — limite aplicado em models/discussion.js).
// `post_id` é sempre uma discussão (posts com parent_id NULL). Quem é atribuído pode fechar/reabrir a discussão e mudar
// as atribuições, junto com o Administrador e o autor.
export const up = (pgm) => {
    pgm.createTable("post_assignees", {
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        user_id: { type: "uuid", notNull: true, references: "users" },
        assigned_by: { type: "uuid", notNull: true, references: "users" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.addConstraint("post_assignees", "post_assignees_pkey", { primaryKey: ["post_id", "user_id"] });
    // "Atribuídas a mim" e a limpeza quando alguém sai do grupo ou desativa a conta buscam pelo usuário.
    pgm.createIndex("post_assignees", ["user_id"]);
};

export const down = false;
