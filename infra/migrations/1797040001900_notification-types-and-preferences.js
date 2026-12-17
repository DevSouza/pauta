// Novos tipos de notificação (atribuição e nova discussão no grupo) e as preferências de cada pessoa: por tipo, se
// quer o aviso no Pauta e se quer o push nos aparelhos. Sem linha para um tipo, valem os padrões de
// models/notification.js.
export const up = (pgm) => {
    pgm.dropConstraint("notifications", "notifications_type_check");
    pgm.addConstraint("notifications", "notifications_type_check", { check: "type IN ('mention', 'assigned', 'new_discussion')" });

    pgm.createTable("notification_preferences", {
        user_id: { type: "uuid", notNull: true, references: "users", onDelete: "CASCADE" },
        type: { type: "varchar(20)", notNull: true },
        in_app: { type: "boolean", notNull: true },
        // Push só faz sentido com o aviso no Pauta ligado (o push abre a notificação).
        push: { type: "boolean", notNull: true },
        updated_at: { type: "timestamptz", notNull: true, default: pgm.func("now()") },
    });
    pgm.addConstraint("notification_preferences", "notification_preferences_pkey", { primaryKey: ["user_id", "type"] });
    pgm.addConstraint("notification_preferences", "notification_preferences_type_check", {
        check: "type IN ('mention', 'assigned', 'new_discussion')",
    });
    pgm.addConstraint("notification_preferences", "notification_preferences_push_check", { check: "in_app OR NOT push" });
};

export const down = false;
