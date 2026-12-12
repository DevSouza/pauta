// Tags de um grupo (cadastradas pelos Administradores) e as tags de cada discussão. Apagar a tag tira a marca de
// todas as discussões; apagar o grupo de vez leva tudo junto.
export const up = (pgm) => {
    pgm.createTable("tags", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        group_id: { type: "uuid", notNull: true, references: "groups", onDelete: "CASCADE" },
        name: { type: "varchar(30)", notNull: true },
        // Chave de uma paleta fixa (models/tag.js), que a tela traduz para cores dos temas claro e escuro.
        color: { type: "varchar(10)", notNull: true, default: "gray" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });
    pgm.sql("CREATE UNIQUE INDEX tags_group_name_unique ON tags (group_id, lower(name));");

    pgm.createTable("post_tags", {
        post_id: { type: "uuid", notNull: true, references: "posts", onDelete: "CASCADE" },
        tag_id: { type: "uuid", notNull: true, references: "tags", onDelete: "CASCADE" },
    });
    pgm.addConstraint("post_tags", "post_tags_pkey", { primaryKey: ["post_id", "tag_id"] });
    pgm.createIndex("post_tags", ["tag_id"]);
};

export const down = false;
