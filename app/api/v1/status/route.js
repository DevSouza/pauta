import controller from "infra/controller.js";
import database from "infra/database.js";

// Saúde da aplicação e do banco (mesmo contrato do clone-tabnews). Sempre consulta o banco na hora.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async () => {
    const updatedAt = new Date().toISOString();

    const versionResult = await database.query("SHOW server_version;");
    const maxConnectionsResult = await database.query("SHOW max_connections;");
    const openedConnectionsResult = await database.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database();");

    return Response.json({
        updated_at: updatedAt,
        dependencies: {
            database: {
                version: versionResult.rows[0].server_version,
                max_connections: parseInt(maxConnectionsResult.rows[0].max_connections, 10),
                opened_connections: openedConnectionsResult.rows[0].count,
            },
        },
    });
});
