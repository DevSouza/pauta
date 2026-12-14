// Assinaturas de Web Push: uma por navegador/aparelho que ativou as notificações. Presa à sessão que ativou: sair,
// sessão vencida, troca de senha e desativação da conta apagam a sessão e, por cascata, a assinatura.
export const up = (pgm) => {
    pgm.createTable("push_subscriptions", {
        id: { type: "uuid", primaryKey: true, default: pgm.func("gen_random_uuid()") },
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        session_id: { type: "uuid", notNull: true, references: "sessions", onDelete: "CASCADE" },
        // URL do serviço de push do navegador (FCM, Mozilla, Apple, Microsoft). Única: o mesmo navegador que troca de
        // conta passa a assinatura para a conta nova.
        endpoint: { type: "varchar(1024)", notNull: true, unique: true },
        p256dh: { type: "varchar(128)", notNull: true },
        auth: { type: "varchar(64)", notNull: true },
        user_agent: { type: "varchar(512)" },
        created_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });

    pgm.createIndex("push_subscriptions", "user_id");
    pgm.createIndex("push_subscriptions", "session_id");
};

export const down = false;
