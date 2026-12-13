// Pedido de autorização: nasce pendente (sem usuário) em /api/oauth/authorize, ganha usuário e código quando a pessoa
// autoriza, e é marcado como usado na troca pelo token. Guardar o usado permite detectar o reuso do código.
export const up = (pgm) => {
    pgm.createTable("oauth_authorizations", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        client_id: { type: "uuid", notNull: true, references: "oauth_clients", onDelete: "CASCADE" },
        redirect_uri: { type: "text", notNull: true },
        state: { type: "text" },
        code_challenge: { type: "varchar(128)", notNull: true },
        scopes: { type: "text[]", notNull: true },
        user_id: { type: "uuid", references: "users", onDelete: "CASCADE" },
        code_hash: { type: "char(64)", unique: true },
        // Preenchido na troca do código: reuso revoga esta conexão.
        grant_id: { type: "uuid", references: "oauth_grants", onDelete: "CASCADE" },
        used_at: { type: "timestamptz" },
        expires_at: { type: "timestamptz", notNull: true },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.createIndex("oauth_authorizations", "client_id");
    pgm.createIndex("oauth_authorizations", "expires_at");
};

export const down = false;
