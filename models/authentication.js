import { UnauthorizedError } from "infra/errors.js";
import { getClientIp } from "infra/validation.js";
import password from "models/password.js";
import session from "models/session.js";
import user from "models/user.js";

// Autenticação por sessão em cookie, para Route Handlers do App Router.
//
//   export const GET = controller.handle(async (request) => {
//       const currentUser = await authentication.getAuthenticatedUser(request);
//       return Response.json(user.toPrivateJSON(currentUser));
//   });

// Mantenha em sincronia com infra/controller.js e proxy.js (repetido lá de propósito).
export const SESSION_COOKIE_NAME = "pauta_session";

function cookieOptions(maxAgeSeconds) {
    return {
        path: "/",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: maxAgeSeconds,
    };
}

// Token do cookie. Funciona com NextRequest (request.cookies) e com um Request comum (cabeçalho Cookie).
function readSessionToken(request) {
    if (request.cookies?.get) return request.cookies.get(SESSION_COOKIE_NAME)?.value || null;

    const header = request.headers.get("cookie") || "";
    for (const part of header.split(";")) {
        const [name, ...value] = part.trim().split("=");
        if (name === SESSION_COOKIE_NAME) return decodeURIComponent(value.join("="));
    }
    return null;
}

// `{ user, session, renewed }` da requisição, ou UnauthorizedError (sem cookie, sessão expirada/revogada, conta
// desativada). `user` é a linha completa do banco: responda sempre com user.toPrivateJSON(user).
async function getAuthenticatedContext(request) {
    const sessionToken = readSessionToken(request);
    const sessionRow = await session.findOneValidByToken(sessionToken);
    const { session: currentSession, renewed } = await session.renewIfNeeded(sessionRow);
    const currentUser = await user.findOneById(currentSession.user_id);

    if (currentUser.deleted_at) {
        throw new UnauthorizedError({ message: "Esta conta está desativada.", action: "Entre novamente para reativar a conta." });
    }

    return { user: currentUser, session: currentSession, sessionToken, renewed };
}

async function getAuthenticatedUser(request) {
    const context = await getAuthenticatedContext(request);
    return context.user;
}

// Confere login (e-mail ou username) e senha. Devolve a linha do usuário — **inclusive de conta desativada**
// (deleted_at preenchido), para o fluxo de login oferecer a reativação — ou lança UnauthorizedError com uma
// mensagem genérica que não revela se o e-mail existe. Não checa e-mail confirmado: isso é regra do login (2A).
async function verifyCredentials(login, plainPassword) {
    const candidate = await user.findOneByLogin(login);
    const passwordMatches = await password.compare(plainPassword ?? "", candidate?.password_hash);

    if (!candidate || !passwordMatches) {
        throw new UnauthorizedError({
            message: "E-mail, username ou senha incorretos.",
            action: "Confira os dados e tente novamente.",
        });
    }

    return candidate;
}

// Cria a sessão registrando IP e navegador da requisição. Devolve a sessão com o `token` em texto puro.
async function createSession(userId, request) {
    return session.create(userId, {
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent") || null,
    });
}

// Grava o cookie de sessão numa NextResponse (ex.: NextResponse.json(...)).
function setSessionCookie(response, sessionToken) {
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, cookieOptions(Math.floor(session.EXPIRATION_IN_MILLISECONDS / 1000)));
    return response;
}

function clearSessionCookie(response) {
    response.cookies.set(SESSION_COOKIE_NAME, "", cookieOptions(0));
    return response;
}

// Se getAuthenticatedContext renovou a sessão, regrava o cookie com o novo prazo. Chame no GET /api/v1/user, que o
// app consulta em toda navegação.
function refreshSessionCookie(response, context) {
    if (context?.renewed && context.sessionToken) setSessionCookie(response, context.sessionToken);
    return response;
}

const authentication = {
    SESSION_COOKIE_NAME,
    readSessionToken,
    getAuthenticatedContext,
    getAuthenticatedUser,
    verifyCredentials,
    createSession,
    setSessionCookie,
    clearSessionCookie,
    refreshSessionCookie,
};

export default authentication;
