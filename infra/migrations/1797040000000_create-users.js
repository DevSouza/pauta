// Usuários. Exclusão de conta é lógica (deleted_at) e, 30 dias depois, os dados pessoais são anonimizados
// (anonymized_at): email, username e password_hash viram NULL. Por isso as três colunas aceitam NULL, mas só
// depois da anonimização (CHECK abaixo).
export const up = (pgm) => {
    pgm.createTable("users", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        // Formato validado na aplicação (models/user.js). Comparação sem diferenciar maiúsculas: índice em lower().
        username: { type: "varchar(30)" },
        // Sempre gravado em minúsculas (models/user.js). 254: limite prático de um endereço de e-mail.
        email: { type: "varchar(254)" },
        name: { type: "varchar(100)", notNull: true },
        // Hash Argon2id no formato PHC ($argon2id$v=19$...).
        password_hash: { type: "text" },
        email_verified_at: { type: "timestamptz" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        // Conta desativada (reativável por 30 dias).
        deleted_at: { type: "timestamptz" },
        // Exclusão definitiva: dados pessoais apagados.
        anonymized_at: { type: "timestamptz" },
    });

    pgm.addConstraint("users", "users_personal_data_present_check", {
        check: "anonymized_at IS NOT NULL OR (email IS NOT NULL AND username IS NOT NULL AND password_hash IS NOT NULL)",
    });
    pgm.addConstraint("users", "users_anonymized_after_deleted_check", {
        check: "anonymized_at IS NULL OR deleted_at IS NOT NULL",
    });

    // Únicos só entre contas não anonimizadas: depois da anonimização o e-mail e o username ficam livres. Uma conta
    // desativada (ainda reativável) continua reservando os dois.
    pgm.sql("CREATE UNIQUE INDEX users_email_unique ON users (lower(email)) WHERE anonymized_at IS NULL;");
    pgm.sql("CREATE UNIQUE INDEX users_username_unique ON users (lower(username)) WHERE anonymized_at IS NULL;");
    // Rotina de anonimização: contas desativadas ainda não anonimizadas.
    pgm.sql("CREATE INDEX users_pending_anonymization_idx ON users (deleted_at) WHERE deleted_at IS NOT NULL AND anonymized_at IS NULL;");
};

export const down = false;
