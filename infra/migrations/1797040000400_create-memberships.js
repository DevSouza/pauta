// Participação de um usuário em um grupo, com o papel daquele grupo.
// Ativa = suspended_at IS NULL AND left_at IS NULL.
// - suspended_at: conta desativada (volta a NULL se a conta for reativada em 30 dias).
// - left_at: saiu, foi removido ou a conta foi anonimizada. Ao voltar (novo convite), a mesma linha é reaproveitada.
export const up = (pgm) => {
    pgm.createTable(
        "memberships",
        {
            group_id: { type: "uuid", notNull: true, references: "groups", onDelete: "CASCADE" },
            user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
            role: { type: "varchar(10)", notNull: true },
            joined_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
            updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
            suspended_at: { type: "timestamptz" },
            left_at: { type: "timestamptz" },
        },
        { constraints: { primaryKey: ["group_id", "user_id"] } },
    );

    pgm.addConstraint("memberships", "memberships_role_check", {
        check: "role IN ('reader', 'commenter', 'writer', 'admin')",
    });

    pgm.createIndex("memberships", "user_id");
};

export const down = false;
