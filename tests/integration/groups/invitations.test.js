import database from "infra/database.js";
import orchestrator from "tests/orchestrator.js";
import {
    call,
    getMembership,
    groupWithAdmin,
    inviteAndGetToken,
    lastEmailId,
    memberWithRole,
    waitForInvitationEmail,
} from "tests/integration/groups/helpers.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
    await orchestrator.clearDatabase();
    await orchestrator.runPendingMigrations();
});

describe("POST /api/v1/groups/[groupId]/invitations", () => {
    test("Administrador convida e o e-mail traz o link /convites/<token>", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Jurídico" });
        const email = orchestrator.uniqueEmail("convidada");

        const { token, invitation, message } = await inviteAndGetToken({ groupId: group.id, cookie, email, role: "commenter" });

        expect(invitation).toMatchObject({ email, role: "commenter", status: "pending" });
        expect(new Date(invitation.expires_at).getTime()).toBeGreaterThan(Date.now() + 6.9 * 24 * 60 * 60 * 1000);
        expect(message.subject).toContain("Jurídico");
        expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

        const list = await call("GET", `/api/v1/groups/${group.id}/invitations`, { cookie });
        expect(list.body.map((item) => item.id)).toEqual([invitation.id]);
    });

    test("Escritor recebe 403; e-mail e papel inválidos 400; membro atual 400", async () => {
        const { group, cookie } = await groupWithAdmin();
        const writer = await memberWithRole(group.id, "writer");

        const asWriter = await call("POST", `/api/v1/groups/${group.id}/invitations`, {
            cookie: writer.cookie,
            body: { email: orchestrator.uniqueEmail(), role: "reader" },
        });
        expect(asWriter.status).toBe(403);

        const badEmail = await call("POST", `/api/v1/groups/${group.id}/invitations`, { cookie, body: { email: "nao-e-email", role: "reader" } });
        expect(badEmail.status).toBe(400);

        const badRole = await call("POST", `/api/v1/groups/${group.id}/invitations`, {
            cookie,
            body: { email: orchestrator.uniqueEmail(), role: "dono" },
        });
        expect(badRole.status).toBe(400);

        const alreadyMember = await call("POST", `/api/v1/groups/${group.id}/invitations`, {
            cookie,
            body: { email: writer.user.email.toUpperCase(), role: "reader" },
        });
        expect(alreadyMember.status).toBe(400);
        expect(alreadyMember.body.message).toMatch(/já faz parte/);
    });

    test("convidar de novo o mesmo e-mail renova o convite: novo link, papel novo, link antigo inválido", async () => {
        const { group, cookie } = await groupWithAdmin();
        const email = orchestrator.uniqueEmail();

        const first = await inviteAndGetToken({ groupId: group.id, cookie, email, role: "reader" });
        const second = await inviteAndGetToken({ groupId: group.id, cookie, email: email.toUpperCase(), role: "writer" });

        expect(second.invitation.id).toBe(first.invitation.id);
        expect(second.invitation.role).toBe("writer");
        expect(second.token).not.toBe(first.token);

        expect((await call("GET", `/api/v1/invitations/${first.token}`)).status).toBe(404);
        expect((await call("GET", `/api/v1/invitations/${second.token}`)).status).toBe(200);

        const pending = await call("GET", `/api/v1/groups/${group.id}/invitations`, { cookie });
        expect(pending.body).toHaveLength(1);
    });
});

describe("GET /api/v1/invitations/[token]", () => {
    test("sem login mostra o convite sem o e-mail completo", async () => {
        const { group, cookie, admin } = await groupWithAdmin({ name: "Vendas" });
        const email = orchestrator.uniqueEmail("ana");
        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email, role: "reader" });

        const response = await call("GET", `/api/v1/invitations/${token}`);

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            status: "pending",
            role: "reader",
            group: { id: group.id, name: "Vendas" },
            invited_by: { id: admin.id },
            email: null,
            email_matches: false,
            has_account: false,
        });
        expect(response.body.email_hint).toMatch(/^a•+@exemplo\.test$/);
    });

    test("logado com o e-mail convidado mostra o e-mail completo; com outro e-mail, não", async () => {
        const { group, cookie } = await groupWithAdmin();
        const invited = await orchestrator.createAuthenticatedUser();
        const other = await orchestrator.createAuthenticatedUser();
        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email });

        const asInvited = await call("GET", `/api/v1/invitations/${token}`, { cookie: invited.cookie });
        expect(asInvited.body).toMatchObject({ email: invited.user.email, email_matches: true, has_account: true });

        const asOther = await call("GET", `/api/v1/invitations/${token}`, { cookie: other.cookie });
        expect(asOther.body).toMatchObject({ email: null, email_matches: false, has_account: true });
    });

    test("token desconhecido responde 404", async () => {
        expect((await call("GET", "/api/v1/invitations/token-que-nao-existe-abcdefghijklmnopqrstuvwx")).status).toBe(404);
    });
});

describe("aceitar e recusar", () => {
    test("a conta convidada aceita e entra no grupo com o papel do convite", async () => {
        const { group, cookie } = await groupWithAdmin();
        const invited = await orchestrator.createAuthenticatedUser();
        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email.toUpperCase(), role: "commenter" });

        const response = await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: invited.cookie });
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ group_id: group.id, status: "accepted" });

        const groupResponse = await call("GET", `/api/v1/groups/${group.id}`, { cookie: invited.cookie });
        expect(groupResponse.body.role).toBe("commenter");

        // Não dá para aceitar de novo, e o convite sai da lista de pendentes.
        expect((await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: invited.cookie })).status).toBe(400);
        expect((await call("GET", `/api/v1/groups/${group.id}/invitations`, { cookie })).body).toEqual([]);
    });

    test("sem sessão 401; outro e-mail 403; e-mail não confirmado 403", async () => {
        const { group, cookie } = await groupWithAdmin();
        const unverified = await orchestrator.createAuthenticatedUser({ emailVerified: false });
        const other = await orchestrator.createAuthenticatedUser();
        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email: unverified.user.email });

        expect((await call("POST", `/api/v1/invitations/${token}/accept`)).status).toBe(401);

        const wrongAccount = await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: other.cookie });
        expect(wrongAccount.status).toBe(403);
        expect(wrongAccount.body.message).toMatch(/outro e-mail/);

        const notVerified = await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: unverified.cookie });
        expect(notVerified.status).toBe(403);
        expect(notVerified.body.message).toMatch(/Confirme seu e-mail/);
    });

    test("recusar: o convite fica recusado e a pessoa não entra", async () => {
        const { group, cookie } = await groupWithAdmin();
        const invited = await orchestrator.createAuthenticatedUser();
        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email });

        const response = await call("POST", `/api/v1/invitations/${token}/decline`, { cookie: invited.cookie });
        expect(response.status).toBe(200);
        expect(response.body.status).toBe("declined");

        expect((await call("GET", `/api/v1/groups/${group.id}`, { cookie: invited.cookie })).status).toBe(404);
        expect((await call("GET", `/api/v1/invitations/${token}`)).body.status).toBe("declined");
        expect((await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: invited.cookie })).status).toBe(400);
    });

    test("convite vencido não pode ser aceito; reenviar gera link novo que funciona", async () => {
        const { group, cookie } = await groupWithAdmin();
        const invited = await orchestrator.createAuthenticatedUser();
        const { token, invitation } = await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email });

        await database.query({
            text: "UPDATE invitations SET expires_at = now() - interval '1 minute' WHERE id = $1;",
            values: [invitation.id],
        });

        const expired = await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: invited.cookie });
        expect(expired.status).toBe(400);
        expect(expired.body.message).toMatch(/expirou/);

        const list = await call("GET", `/api/v1/groups/${group.id}/invitations`, { cookie });
        expect(list.body[0].status).toBe("expired");

        const previousId = await lastEmailId(invited.user.email);
        const resent = await call("POST", `/api/v1/groups/${group.id}/invitations/${invitation.id}/resend`, { cookie });
        expect(resent.status).toBe(200);
        expect(resent.body.status).toBe("pending");

        const { token: newToken } = await waitForInvitationEmail(invited.user.email, previousId);
        expect(newToken).not.toBe(token);
        expect((await call("POST", `/api/v1/invitations/${newToken}/accept`, { cookie: invited.cookie })).status).toBe(200);
    });

    test("convite cancelado não pode ser aceito; cancelar de novo responde 404", async () => {
        const { group, cookie } = await groupWithAdmin();
        const invited = await orchestrator.createAuthenticatedUser();
        const { token, invitation } = await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email });

        const revoked = await call("DELETE", `/api/v1/groups/${group.id}/invitations/${invitation.id}`, { cookie });
        expect(revoked.status).toBe(200);
        expect(revoked.body.status).toBe("revoked");

        const accept = await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: invited.cookie });
        expect(accept.status).toBe(400);
        expect(accept.body.message).toMatch(/cancelado/);

        expect((await call("DELETE", `/api/v1/groups/${group.id}/invitations/${invitation.id}`, { cookie })).status).toBe(404);
    });

    test("ex-membro volta pela mesma participação, com o papel novo", async () => {
        const { group, cookie } = await groupWithAdmin();
        const former = await orchestrator.createAuthenticatedUser();
        await orchestrator.addMember(group.id, former.user.id, "admin", { left: true });

        const { token } = await inviteAndGetToken({ groupId: group.id, cookie, email: former.user.email, role: "reader" });
        expect((await call("POST", `/api/v1/invitations/${token}/accept`, { cookie: former.cookie })).status).toBe(200);

        const membership = await getMembership(group.id, former.user.id);
        expect(membership).toMatchObject({ role: "reader", left_at: null });
    });
});

describe("GET /api/v1/invitations (meus convites)", () => {
    test("lista os pendentes para o e-mail do usuário e permite aceitar pelo id", async () => {
        const { group, cookie } = await groupWithAdmin({ name: "Grupo A" });
        const second = await groupWithAdmin({ name: "Grupo B" });
        const invited = await orchestrator.createAuthenticatedUser();
        const other = await orchestrator.createAuthenticatedUser();

        await inviteAndGetToken({ groupId: group.id, cookie, email: invited.user.email, role: "writer" });
        const { invitation: expiredInvitation } = await inviteAndGetToken({
            groupId: second.group.id,
            cookie: second.cookie,
            email: invited.user.email,
        });
        await database.query({
            text: "UPDATE invitations SET expires_at = now() - interval '1 minute' WHERE id = $1;",
            values: [expiredInvitation.id],
        });

        const list = await call("GET", "/api/v1/invitations", { cookie: invited.cookie });
        expect(list.status).toBe(200);
        expect(list.body).toEqual([expect.objectContaining({ role: "writer", group: expect.objectContaining({ name: "Grupo A" }) })]);

        const invitationId = list.body[0].id;
        expect((await call("GET", `/api/v1/invitations/${invitationId}`, { cookie: other.cookie })).status).toBe(404);
        expect((await call("POST", `/api/v1/invitations/${invitationId}/accept`, { cookie: other.cookie })).status).toBe(403);

        expect((await call("POST", `/api/v1/invitations/${invitationId}/accept`, { cookie: invited.cookie })).status).toBe(200);
        expect((await call("GET", "/api/v1/invitations", { cookie: invited.cookie })).body).toEqual([]);
    });

    test("sem sessão responde 401", async () => {
        expect((await call("GET", "/api/v1/invitations")).status).toBe(401);
    });
});
