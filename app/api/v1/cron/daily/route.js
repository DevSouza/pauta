import controller from "infra/controller.js";
import cron from "infra/cron.js";
import maintenance from "models/maintenance.js";

// Rotinas diárias de manutenção (models/maintenance.js), chamadas pelo cron da Vercel (vercel.json) com
// `Authorization: Bearer <CRON_SECRET>`. Responde 200 mesmo se uma rotina falhar: o corpo diz qual (`errors`) e o
// detalhe vai para o log.
export const dynamic = "force-dynamic";
// Anonimização e limpeza podem passar de alguns segundos em bases grandes.
export const maxDuration = 60;

export const GET = controller.handle(async (request) => {
    cron.assertCronRequest(request);
    const { results, errors } = await maintenance.runDaily();
    return Response.json({ ran_at: new Date().toISOString(), results, errors });
});
