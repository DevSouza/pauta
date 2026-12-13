// Aplicativos (IAs) que pedem acesso pelo OAuth: registrados pelo DCR (client_id = UUID) ou identificados pela URL do
// documento de metadados (CIMD, client_id = URL). Todos são clientes públicos: não há segredo, o PKCE protege a troca.
export const up = (pgm) => {
    pgm.createTable("oauth_clients", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        client_id: { type: "varchar(500)", notNull: true, unique: true },
        // Nome informado pelo próprio aplicativo: não é verificado.
        name: { type: "varchar(100)", notNull: true },
        redirect_uris: { type: "text[]", notNull: true },
        // Só CIMD: quando o documento foi buscado pela última vez.
        metadata_fetched_at: { type: "timestamptz" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });
};

export const down = false;
