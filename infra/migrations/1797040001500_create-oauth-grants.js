// Conexão de um usuário com um aplicativo ("Conta > Conexões"). Revogar = apagar a linha (os tokens vão junto).
export const up = (pgm) => {
    pgm.createTable("oauth_grants", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        client_id: { type: "uuid", notNull: true, references: "oauth_clients", onDelete: "CASCADE" },
        scopes: { type: "text[]", notNull: true },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        last_used_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.createIndex("oauth_grants", "user_id");
    pgm.createIndex("oauth_grants", "client_id");
};

export const down = false;
