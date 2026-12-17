import { createHash, randomBytes } from "node:crypto";
import database from "infra/database.js";
import { call, createComment, createDiscussion, createScenario, prepareDatabase } from "tests/integration/discussions/helpers.js";
import orchestrator from "tests/orchestrator.js";

const BASE = orchestrator.BASE_URL;
const REDIRECT_URI = "http://localhost:33418/callback";

beforeAll(prepareDatabase);

async function register(body = {}) {
    const response = await fetch(`${BASE}/api/oauth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-real-ip": orchestrator.uniqueIp() },
        body: JSON.stringify({ client_name: "IA de Teste", redirect_uris: [REDIRECT_URI], ...body }),
    });
    return { status: response.status, body: await response.json() };
}

async function authorize(params) {
    const response = await fetch(`${BASE}/api/oauth/authorize?${new URLSearchParams(params)}`, {
        redirect: "manual",
        headers: { "x-real-ip": orchestrator.uniqueIp() },
    });
    return { status: response.status, location: new URL(response.headers.get("location")) };
}

async function token(params, path = "/api/oauth/token") {
    const response = await fetch(`${BASE}${path}`, {
        method: "POST",
        headers: { "x-real-ip": orchestrator.uniqueIp(), Origin: "https://ia.exemplo.test" },
        body: new URLSearchParams(params),
    });
    return { status: response.status, body: await response.json() };
}

function pkce() {
    const verifier = randomBytes(32).toString("base64url");
    return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

// Até o código de autorização: registro, pedido e aprovação pela pessoa logada.
async function getCode(cookie, { allowWrite = true } = {}) {
    const { body: client } = await register();
    const { verifier, challenge } = pkce();
    const { location } = await authorize({
        client_id: client.client_id,
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "abc",
        resource: `${BASE}/api/mcp`,
    });
    const authorizationId = location.pathname.split("/").pop();
    const decision = await call(`/api/v1/oauth/authorizations/${authorizationId}`, {
        method: "POST",
        cookie,
        body: { approve: true, allow_write: allowWrite },
    });
    const redirect = new URL(decision.body.redirect_to);
    const exchange = {
        grant_type: "authorization_code",
        code: redirect.searchParams.get("code"),
        client_id: client.client_id,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier,
    };
    return { client, authorizationId, redirect, exchange };
}

async function connect(cookie, options) {
    const flow = await getCode(cookie, options);
    const { status, body } = await token(flow.exchange);
    if (status !== 200) throw new Error(`token: ${status} ${JSON.stringify(body)}`);
    return { ...body, client: flow.client };
}

async function rpc(accessToken, method, params = {}, headers = {}) {
    const response = await fetch(`${BASE}/api/mcp`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            ...headers,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const text = await response.text();
    // O modo legado responde como SSE ("data: {...}"); o atual, como JSON.
    const data = text.match(/^data: (.*)$/m)?.[1] ?? text;
    return { status: response.status, headers: response.headers, body: data ? JSON.parse(data) : null };
}

async function callTool(accessToken, name, args = {}) {
    const { body } = await rpc(accessToken, "tools/call", { name, arguments: args });
    const text = body.result.content[0].text;
    return { isError: Boolean(body.result.isError), text, data: body.result.isError ? null : JSON.parse(text) };
}

describe("descoberta", () => {
    test("401 aponta para os metadados, que apontam para o servidor de autorização", async () => {
        const denied = await rpc(null, "tools/list");
        expect(denied.status).toBe(401);
        const challenge = denied.headers.get("www-authenticate");
        // Anunciar um escopo aqui faria o cliente pedir só ele.
        expect(challenge).not.toContain("scope=");
        const metadataUrl = challenge.match(/resource_metadata="([^"]+)"/)[1];
        expect(metadataUrl).toBe(`${BASE}/.well-known/oauth-protected-resource/api/mcp`);

        const resource = await (await fetch(metadataUrl)).json();
        expect(resource).toMatchObject({ resource: `${BASE}/api/mcp`, authorization_servers: [BASE] });
        const server = await (await fetch(`${BASE}/.well-known/oauth-authorization-server`)).json();
        expect(server).toMatchObject({
            issuer: BASE,
            token_endpoint: `${BASE}/api/oauth/token`,
            code_challenge_methods_supported: ["S256"],
        });
    });

    test("token inventado, Origin de outro site e GET são recusados", async () => {
        expect((await rpc("pauta_at_invalido", "tools/list")).status).toBe(401);
        expect((await rpc("x", "tools/list", {}, { Origin: "https://malicioso.example" })).status).toBe(403);
        expect((await fetch(`${BASE}/api/mcp`)).status).toBe(405);
    });
});

describe("autorização", () => {
    test("registro recusa redirect_uri perigoso", async () => {
        for (const uri of ["javascript:alert(1)", "http://malicioso.example/cb", "data:text/html,x"]) {
            const { status, body } = await register({ redirect_uris: [uri] });
            expect([status, body.error]).toEqual([400, "invalid_redirect_uri"]);
        }
    });

    test("cliente ou redirect_uri inválido não redireciona para fora; sem PKCE devolve erro ao cliente", async () => {
        const { body: client } = await register();
        const { location } = await authorize({ client_id: client.client_id, redirect_uri: "https://outro.example/cb" });
        expect(location.href).toBe(`${BASE}/autorizar/invalido`);

        const noPkce = await authorize({ client_id: client.client_id, redirect_uri: REDIRECT_URI, response_type: "code" });
        expect(noPkce.location.origin).toBe("http://localhost:33418");
        expect(noPkce.location.searchParams.get("error")).toBe("invalid_request");
        expect(noPkce.location.searchParams.get("iss")).toBe(BASE);
    });

    test("a tela exige login e o pedido só é respondido uma vez", async () => {
        const { writer } = await createScenario();
        const { authorizationId, redirect } = await getCode(writer.cookie);
        expect(redirect.searchParams.get("state")).toBe("abc");
        expect(redirect.searchParams.get("iss")).toBe(BASE);

        expect((await call(`/api/v1/oauth/authorizations/${authorizationId}`)).status).toBe(401);
        const again = await call(`/api/v1/oauth/authorizations/${authorizationId}`, {
            method: "POST",
            cookie: writer.cookie,
            body: { approve: true },
        });
        expect(again.status).toBe(404);
    });

    test("verificador errado não troca o código", async () => {
        const { writer } = await createScenario();
        const { exchange } = await getCode(writer.cookie);
        const wrong = await token({ ...exchange, code_verifier: pkce().verifier });
        expect([wrong.status, wrong.body.error]).toEqual([400, "invalid_grant"]);
    });

    test("código reusado derruba a conexão", async () => {
        const { writer } = await createScenario();
        const { exchange } = await getCode(writer.cookie);
        const first = await token(exchange);
        expect(first.status).toBe(200);
        expect((await token(exchange)).body.error).toBe("invalid_grant");
        expect((await rpc(first.body.access_token, "tools/list")).status).toBe(401);
    });

    test("refresh é trocado a cada uso, e o reuso derruba a conexão", async () => {
        const { writer } = await createScenario();
        const tokens = await connect(writer.cookie);
        const params = { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.client.client_id };

        const renewed = await token(params);
        expect(renewed.status).toBe(200);
        expect(renewed.body.refresh_token).not.toBe(tokens.refresh_token);
        expect((await rpc(renewed.body.access_token, "tools/list")).status).toBe(200);

        expect((await token(params)).body.error).toBe("invalid_grant");
        expect((await rpc(renewed.body.access_token, "tools/list")).status).toBe(401);
    });

    test("revogação pelo aplicativo, pela tela de conexões e pela troca de senha", async () => {
        const { writer, reader } = await createScenario();

        const byClient = await connect(writer.cookie);
        await token({ token: byClient.refresh_token, client_id: byClient.client.client_id }, "/api/oauth/revoke");
        expect((await rpc(byClient.access_token, "tools/list")).status).toBe(401);

        const byUser = await connect(writer.cookie);
        const { body } = await call("/api/v1/oauth/grants", { cookie: writer.cookie });
        expect(body.mcp_url).toBe(`${BASE}/api/mcp`);
        expect(body.grants).toEqual([expect.objectContaining({ client_name: "IA de Teste", can_write: true })]);
        const path = `/api/v1/oauth/grants/${body.grants[0].id}`;
        expect((await call(path, { method: "DELETE", cookie: reader.cookie })).status).toBe(404);
        expect((await call(path, { method: "DELETE", cookie: writer.cookie })).status).toBe(204);
        expect((await rpc(byUser.access_token, "tools/list")).status).toBe(401);

        const byPassword = await connect(writer.cookie);
        const changed = await call("/api/v1/user/password", {
            method: "PATCH",
            cookie: writer.cookie,
            body: { current_password: orchestrator.DEFAULT_PASSWORD, new_password: "outra-senha-bem-grande" },
        });
        expect(changed.status).toBeLessThan(300);
        expect((await rpc(byPassword.access_token, "tools/list")).status).toBe(401);
    });

    test("o banco não guarda os tokens em texto puro", async () => {
        const { writer } = await createScenario();
        const tokens = await connect(writer.cookie);
        const result = await database.query({
            text: "SELECT count(*)::int AS n FROM oauth_tokens WHERE token_hash IN ($1, $2);",
            values: [tokens.access_token, tokens.refresh_token],
        });
        expect(result.rows[0].n).toBe(0);
    });
});

describe("ferramentas", () => {
    test("protocolo: initialize e lista de ferramentas, sem exclusão", async () => {
        const { writer } = await createScenario();
        const { access_token: accessToken } = await connect(writer.cookie);

        const init = await rpc(accessToken, "initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "jest", version: "1" },
        });
        expect(init.body.result.serverInfo.name).toBe("pauta");

        const names = (await rpc(accessToken, "tools/list")).body.result.tools.map((item) => item.name);
        expect(names.sort()).toEqual(
            [
                "add_comment",
                "create_discussion",
                "get_discussion",
                "list_discussions",
                "list_groups",
                "list_members",
                "list_tags",
                "set_discussion_assignees",
                "set_discussion_dates",
                "set_discussion_tags",
                "update_comment",
                "update_discussion",
            ].sort(),
        );
    });

    test("ler, criar, comentar e editar o que é seu", async () => {
        const { group, writer, commenter } = await createScenario();
        const { access_token: accessToken } = await connect(writer.cookie);

        const groups = await callTool(accessToken, "list_groups");
        expect(groups.data).toEqual([expect.objectContaining({ id: group.id, role: "writer" })]);

        const created = await callTool(accessToken, "create_discussion", {
            group_id: group.id,
            title: "Trocar de gateway",
            content_md: `Falar com @${commenter.user.username}.`,
        });
        expect(created.data).toMatchObject({ number: 1, status: "open", revision: 1 });
        await createComment(created.data.id, commenter.cookie, "Apoio.");

        const read = await callTool(accessToken, "get_discussion", { discussion_id: created.data.id });
        expect(read.data.content_md).toBe(`Falar com @${commenter.user.username}.`);
        expect(read.data.comments.map((item) => item.content_md)).toEqual(["Apoio."]);

        const found = await callTool(accessToken, "list_discussions", { group_id: group.id, query: "gateway" });
        expect(found.data.discussions).toHaveLength(1);

        const edited = await callTool(accessToken, "update_discussion", {
            discussion_id: created.data.id,
            content_md: "Novo texto.",
            base_revision: 1,
        });
        expect(edited.data).toMatchObject({ content_md: "Novo texto.", revision: 2, tasks: { total: 0, done: 0 } });

        const withTasks = await callTool(accessToken, "update_discussion", {
            discussion_id: created.data.id,
            content_md: "Novo texto.\n- [x] Falar com o banco\n- [ ] Assinar",
            base_revision: 2,
        });
        expect(withTasks.data.tasks).toEqual({ total: 2, done: 1 });
        const listed = await callTool(accessToken, "list_discussions", { group_id: group.id });
        expect(listed.data.discussions[0].tasks).toEqual({ total: 2, done: 1 });
        const stale = await callTool(accessToken, "update_discussion", {
            discussion_id: created.data.id,
            content_md: "Por cima.",
            base_revision: 1,
        });
        expect(stale.isError).toBe(true);

        const answer = await callTool(accessToken, "add_comment", { discussion_id: created.data.id, content_md: "Feito." });
        const fixed = await callTool(accessToken, "update_comment", {
            comment_id: answer.data.id,
            content_md: "Feito hoje.",
            base_revision: 1,
        });
        expect(fixed.data.content_md).toBe("Feito hoje.");
    });

    test("membros, tags, datas e atribuições", async () => {
        const { group, admin, writer, commenter, reader } = await createScenario();
        for (const name of ["Urgente", "Financeiro"]) {
            await call(`/api/v1/groups/${group.id}/tags`, { method: "POST", cookie: admin.cookie, body: { name, color: "red" } });
        }
        const { access_token: accessToken } = await connect(writer.cookie);

        const members = await callTool(accessToken, "list_members", { group_id: group.id });
        expect(members.data).toHaveLength(6);
        const memberOf = (person) => members.data.find((item) => item.name === person.user.name);
        expect(memberOf(reader)).toMatchObject({ role: "reader", can_be_assigned: false });
        expect(memberOf(commenter)).toMatchObject({ role: "commenter", can_be_assigned: true });

        const tags = await callTool(accessToken, "list_tags", { group_id: group.id });
        expect(tags.data).toEqual([
            { name: "Financeiro", color: "red" },
            { name: "Urgente", color: "red" },
        ]);

        const created = await callTool(accessToken, "create_discussion", {
            group_id: group.id,
            title: "Fechamento do mês",
            content_md: "Checklist.",
            tags: ["urgente"],
            assignees: [`@${memberOf(commenter).username}`],
            start_date: "2026-12-01",
            end_date: "2026-12-20",
        });
        expect(created.data).toMatchObject({
            tags: ["Urgente"],
            assignees: [{ username: memberOf(commenter).username, name: commenter.user.name }],
            start_date: "2026-12-01",
            end_date: "2026-12-20",
        });
        const discussionId = created.data.id;

        const retagged = await callTool(accessToken, "set_discussion_tags", { discussion_id: discussionId, tags: ["Financeiro", "Urgente"] });
        expect(retagged.data.tags).toEqual(["Financeiro", "Urgente"]);
        expect((await callTool(accessToken, "set_discussion_tags", { discussion_id: discussionId, tags: ["inexistente"] })).isError).toBe(true);

        const filtered = await callTool(accessToken, "list_discussions", { group_id: group.id, tag: "financeiro" });
        expect(filtered.data.discussions.map((item) => item.id)).toEqual([discussionId]);

        const dated = await callTool(accessToken, "set_discussion_dates", { discussion_id: discussionId, start_date: null, end_date: "2026-12-31" });
        expect(dated.data).toMatchObject({ start_date: null, end_date: "2026-12-31" });
        const backwards = await callTool(accessToken, "set_discussion_dates", {
            discussion_id: discussionId,
            start_date: "2026-12-31",
            end_date: "2026-12-01",
        });
        expect(backwards.isError).toBe(true);

        const readerAssigned = await callTool(accessToken, "set_discussion_assignees", {
            discussion_id: discussionId,
            assignees: [memberOf(reader).username],
        });
        expect(readerAssigned.isError).toBe(true);
        const cleared = await callTool(accessToken, "set_discussion_assignees", { discussion_id: discussionId, assignees: [] });
        expect(cleared.data.assignees).toEqual([]);
    });

    test("só quem organiza no site organiza pela conexão", async () => {
        const { group, writer, commenter } = await createScenario();
        const theirs = await createDiscussion(group.id, writer.cookie);
        const { access_token: accessToken } = await connect(commenter.cookie);

        for (const [name, args] of [
            ["set_discussion_tags", { discussion_id: theirs.id, tags: [] }],
            ["set_discussion_dates", { discussion_id: theirs.id, start_date: null, end_date: "2026-12-31" }],
            ["set_discussion_assignees", { discussion_id: theirs.id, assignees: [] }],
        ]) {
            expect((await callTool(accessToken, name, args)).isError).toBe(true);
        }
    });

    test("Administrador não edita discussão de outra pessoa pela conexão", async () => {
        const { group, admin, writer } = await createScenario();
        const theirs = await createDiscussion(group.id, writer.cookie);
        const { access_token: accessToken } = await connect(admin.cookie);

        const result = await callTool(accessToken, "update_discussion", {
            discussion_id: theirs.id,
            title: "Outro título",
            base_revision: 1,
        });
        expect(result.isError).toBe(true);
    });

    test("quem não é do grupo não vê nada", async () => {
        const { group, writer, outsider } = await createScenario();
        const theirs = await createDiscussion(group.id, writer.cookie);
        const { access_token: accessToken } = await connect(outsider.cookie);

        for (const [name, args] of [
            ["list_discussions", { group_id: group.id }],
            ["list_members", { group_id: group.id }],
            ["list_tags", { group_id: group.id }],
            ["get_discussion", { discussion_id: theirs.id }],
            ["add_comment", { discussion_id: theirs.id, content_md: "oi" }],
        ]) {
            expect((await callTool(accessToken, name, args)).isError).toBe(true);
        }
    });

    test("conexão só de leitura não tem ferramentas de escrita", async () => {
        const { group, writer } = await createScenario();
        const tokens = await connect(writer.cookie, { allowWrite: false });
        expect(tokens.scope).toBe("pauta:read");

        const names = (await rpc(tokens.access_token, "tools/list")).body.result.tools.map((item) => item.name);
        expect(names).not.toContain("create_discussion");
        const attempt = await rpc(tokens.access_token, "tools/call", {
            name: "create_discussion",
            arguments: { group_id: group.id, title: "x", content_md: "y" },
        });
        expect(attempt.body.error ?? attempt.body.result.isError).toBeTruthy();
        expect((await call(`/api/v1/groups/${group.id}/discussions`, { cookie: writer.cookie })).body.discussions).toEqual([]);
    });
});
