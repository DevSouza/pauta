import orchestrator from "tests/orchestrator.js";

// Helpers da suíte de conta. Toda chamada manda um `x-real-ip` único (a não ser que outro seja passado), para o
// rate limit por IP não misturar testes.

// Momento "agora" no relógio do Mailpit, para o filtro `since` do orchestrator.getLastEmail. O relógio do Docker
// (VM do WSL) pode estar defasado em relação ao do host em vários segundos; o header `Date` da resposta HTTP do
// Mailpit dá a hora dele. Margem de 2 s para a resolução de 1 s do header.
export async function mailSince() {
    const response = await fetch(`${process.env.MAILPIT_URL || "http://localhost:8026"}/api/v1/info`);
    const mailpitNow = new Date(response.headers.get("date")).getTime();
    return new Date((Number.isFinite(mailpitNow) ? mailpitNow : Date.now()) - 2000);
}

export async function call(path, { method = "GET", body, cookie, ip = orchestrator.uniqueIp(), headers = {} } = {}) {
    const response = await fetch(`${orchestrator.BASE_URL}${path}`, {
        method,
        headers: {
            "x-real-ip": ip,
            ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            ...(cookie ? { cookie } : {}),
            ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        redirect: "manual",
    });
    const text = await response.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = text;
    }
    return { status: response.status, body: json, headers: response.headers };
}

// Valor do cookie de sessão gravado pela resposta (ou null). `""` quando a resposta apagou o cookie.
export function sessionCookieFrom(response) {
    const setCookies = response.headers.getSetCookie?.() ?? [];
    const raw = setCookies.find((value) => value.startsWith("pauta_session="));
    if (!raw) return null;
    return raw.split(";")[0].slice("pauta_session=".length);
}

export function newSignup(overrides = {}) {
    return {
        name: "Ana Souza",
        username: orchestrator.uniqueUsername("ana"),
        email: orchestrator.uniqueEmail("ana"),
        password: "uma-senha-boa-123",
        ...overrides,
    };
}

// Cadastra pela API e confirma o e-mail pelo link recebido. Devolve os dados usados.
export async function signupAndConfirm(overrides = {}) {
    const data = newSignup(overrides);
    const since = await mailSince();
    const response = await call("/api/v1/users", { method: "POST", body: data });
    if (response.status !== 201) throw new Error(`cadastro falhou: ${response.status} ${JSON.stringify(response.body)}`);

    const message = await orchestrator.getLastEmail(data.email, { since });
    const token = orchestrator.extractTokenFromLink(orchestrator.extractLink(message.text, "/confirmar-email/"));
    const confirmed = await call(`/api/v1/email-verifications/${token}`, { method: "PATCH" });
    if (confirmed.status !== 200) throw new Error(`confirmação falhou: ${confirmed.status}`);
    return data;
}

// Login pela API. Devolve a resposta + `cookie` pronto para o header.
export async function login(loginValue, password, extra = {}) {
    const response = await call("/api/v1/sessions", { method: "POST", body: { login: loginValue, password, ...extra } });
    const token = sessionCookieFrom(response);
    return { ...response, cookie: token ? orchestrator.sessionCookie(token) : null };
}
