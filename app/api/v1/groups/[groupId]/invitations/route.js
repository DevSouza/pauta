import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import invitation from "models/invitation.js";

export const dynamic = "force-dynamic";

// Convites pendentes do grupo (inclusive vencidos). Administrador.
export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    return Response.json(await invitation.listForGroup(currentUser.id, groupId));
});

// Convida por e-mail. Corpo: `{ "email": "...", "role": "..." }`. 201 para convite novo; 200 quando renova um
// convite pendente para o mesmo e-mail (novo link e novo prazo).
export const POST = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);
    const { invitation: created, renewed } = await invitation.create(currentUser, groupId, { email: body.email, role: body.role });
    return Response.json(created, { status: renewed ? 200 : 201 });
});
