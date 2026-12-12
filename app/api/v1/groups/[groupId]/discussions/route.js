import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import discussion from "models/discussion.js";

// GET: discussões do grupo, com filtros (status, assignee, author, tag, q) e paginação (page, per_page).
// POST: cria uma discussão (Escritor+). Corpo: { title, content_md, assignee_ids? } (até 10 pessoas atribuídas).
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const searchParams = request.nextUrl.searchParams;

    const result = await discussion.listByGroup(currentUser.id, groupId, {
        status: searchParams.get("status") ?? undefined,
        assignee: searchParams.get("assignee") ?? undefined,
        author: searchParams.get("author") ?? undefined,
        tag: searchParams.get("tag") ?? undefined,
        q: searchParams.get("q") ?? undefined,
        page: searchParams.get("page") ?? undefined,
        per_page: searchParams.get("per_page") ?? undefined,
    });

    return Response.json(result);
});

export const POST = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const body = await controller.readJson(request);

    const created = await discussion.create(currentUser.id, groupId, body);
    return Response.json(created, { status: 201 });
});
