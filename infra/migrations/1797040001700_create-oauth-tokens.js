// Tokens de acesso e de renovação das conexões. Guardamos só o hash; o refresh token é trocado a cada uso e o antigo
// fica marcado (`used_at`) para detectar reuso.
export const up = (pgm) => {
    pgm.createTable("oauth_tokens", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        grant_id: { type: "uuid", notNull: true, references: "oauth_grants", onDelete: "CASCADE" },
        type: { type: "varchar(10)", notNull: true },
        token_hash: { type: "char(64)", notNull: true, unique: true },
        expires_at: { type: "timestamptz", notNull: true },
        used_at: { type: "timestamptz" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.addConstraint("oauth_tokens", "oauth_tokens_type_check", { check: "type IN ('access', 'refresh')" });
    pgm.createIndex("oauth_tokens", "grant_id");
    pgm.createIndex("oauth_tokens", "expires_at");
};

export const down = false;
