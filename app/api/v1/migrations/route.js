import controller from "infra/controller.js";
import { ForbiddenError } from "infra/errors.js";
import migrator from "models/migrator.js";

// GET lista as migrations pendentes; POST executa. Mesmo contrato do clone-tabnews, para os testes de integração
// prepararem o banco. Em produção fica desligado: lá as migrations rodam no deploy (`npm run migrations:deploy`),
// porque um endpoint público que altera o schema seria uma porta aberta.
export const dynamic = "force-dynamic";

function assertNotProduction() {
    if (process.env.NODE_ENV === "production") {
        throw new ForbiddenError({
            message: "Migrations não podem ser executadas por HTTP em produção.",
            action: "Rode `npm run migrations:deploy` no processo de deploy.",
        });
    }
}

export const GET = controller.handle(async () => {
    assertNotProduction();
    const pendingMigrations = await migrator.listPendingMigrations();
    return Response.json(pendingMigrations, { status: 200 });
});

export const POST = controller.handle(async () => {
    assertNotProduction();
    const migratedMigrations = await migrator.runPendingMigrations();
    return Response.json(migratedMigrations, { status: migratedMigrations.length > 0 ? 201 : 200 });
});
