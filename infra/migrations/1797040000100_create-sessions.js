// Sessões de login. O cookie carrega o token; aqui fica só o hash SHA-256 dele (models/token.js).
export const up = (pgm) => {
    pgm.createTable("sessions", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        token_hash: { type: "char(64)", notNull: true, unique: true },
        expires_at: { type: "timestamptz", notNull: true },
        ip: { type: "varchar(64)" },
        user_agent: { type: "varchar(512)" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        last_used_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.createIndex("sessions", "user_id");
    pgm.createIndex("sessions", "expires_at");
};

export const down = false;
