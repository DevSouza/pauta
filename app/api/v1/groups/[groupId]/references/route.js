import controller from "infra/controller.js";
import authentication from "models/authentication.js";
import reference from "models/reference.js";

// GET ?numbers=1,2 ou ?q=texto: membros e discussões para o auto-complete e para exibir @menções e #referências.
export const dynamic = "force-dynamic";

export const GET = controller.handle(async (request, { params }) => {
    const { groupId } = await params;
    const currentUser = await authentication.getAuthenticatedUser(request);
    const searchParams = request.nextUrl.searchParams;
    return Response.json(
        await reference.list(currentUser.id, groupId, {
            numbers: searchParams.get("numbers") ?? undefined,
            q: searchParams.get("q") ?? undefined,
        }),
    );
});
