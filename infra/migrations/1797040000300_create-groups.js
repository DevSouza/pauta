// Grupos (sempre privados). Arquivado = somente leitura para todos. Excluído = na lixeira por 30 dias, sem acesso
// para ninguém; depois a rotina apaga de vez (as FKs com ON DELETE CASCADE levam membros, convites, discussões e
// comentários junto).
export const up = (pgm) => {
    pgm.createTable("groups", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        name: { type: "varchar(80)", notNull: true },
        description: { type: "varchar(500)", notNull: true, default: "" },
        created_by: { type: "uuid", notNull: true, references: "users" },
        // Contador para o número sequencial das discussões (#1, #2...). Incrementado com
        // UPDATE ... RETURNING dentro da transação que cria a discussão.
        last_discussion_number: { type: "integer", notNull: true, default: 0 },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
        archived_at: { type: "timestamptz" },
        archived_by: { type: "uuid", references: "users" },
        deleted_at: { type: "timestamptz" },
        deleted_by: { type: "uuid", references: "users" },
    });

    pgm.addConstraint("groups", "groups_archived_consistency_check", {
        check: "(archived_at IS NULL) = (archived_by IS NULL)",
    });
    pgm.addConstraint("groups", "groups_deleted_consistency_check", {
        check: "(deleted_at IS NULL) = (deleted_by IS NULL)",
    });
    pgm.addConstraint("groups", "groups_name_not_blank_check", { check: "length(btrim(name)) > 0" });

    // Rotina de exclusão definitiva e tela da lixeira.
    pgm.sql("CREATE INDEX groups_deleted_at_idx ON groups (deleted_at) WHERE deleted_at IS NOT NULL;");
};

export const down = false;
