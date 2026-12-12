// Tokens de uso único enviados por e-mail: confirmação de cadastro, recuperação de senha e troca de e-mail.
// Guardamos só o hash; `used_at` marca o uso.
export const up = (pgm) => {
    pgm.createTable("auth_tokens", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        type: { type: "varchar(20)", notNull: true },
        token_hash: { type: "char(64)", notNull: true, unique: true },
        // Só para type = 'change_email': o endereço novo, confirmado quando o link é aberto.
        new_email: { type: "varchar(254)" },
        expires_at: { type: "timestamptz", notNull: true },
        used_at: { type: "timestamptz" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.addConstraint("auth_tokens", "auth_tokens_type_check", {
        check: "type IN ('verify_email', 'reset_password', 'change_email')",
    });
    pgm.addConstraint("auth_tokens", "auth_tokens_new_email_check", {
        check: "(type = 'change_email') = (new_email IS NOT NULL)",
    });

    pgm.createIndex("auth_tokens", ["user_id", "type"]);
};

export const down = false;
