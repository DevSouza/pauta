// Convites por e-mail para um grupo. Valem 7 dias e só podem ser aceitos pela conta com o mesmo e-mail.
export const up = (pgm) => {
    pgm.createTable("invitations", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        group_id: { type: "uuid", notNull: true, references: "groups", onDelete: "CASCADE" },
        invited_by: { type: "uuid", notNull: true, references: "users" },
        // Sempre em minúsculas.
        email: { type: "varchar(254)", notNull: true },
        role: { type: "varchar(10)", notNull: true },
        status: { type: "varchar(10)", notNull: true, default: "pending" },
        token_hash: { type: "char(64)", notNull: true, unique: true },
        expires_at: { type: "timestamptz", notNull: true, default: pgm.func("now() + interval '7 days'") },
        responded_at: { type: "timestamptz" },
        accepted_user_id: { type: "uuid", references: "users" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.addConstraint("invitations", "invitations_role_check", {
        check: "role IN ('reader', 'commenter', 'writer', 'admin')",
    });
    pgm.addConstraint("invitations", "invitations_status_check", {
        check: "status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')",
    });
    pgm.addConstraint("invitations", "invitations_accepted_user_check", {
        check: "(status = 'accepted') = (accepted_user_id IS NOT NULL)",
    });

    // No máximo um convite pendente por e-mail em cada grupo (reenviar = renovar o existente).
    pgm.sql("CREATE UNIQUE INDEX invitations_pending_unique ON invitations (group_id, lower(email)) WHERE status = 'pending';");
    // "Meus convites pendentes".
    pgm.sql("CREATE INDEX invitations_email_idx ON invitations (lower(email)) WHERE status = 'pending';");
};

export const down = false;
