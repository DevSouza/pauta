import { NextResponse } from "next/server";
import {
    ForbiddenError,
    InternalServerError,
    NotFoundError,
    ServiceError,
    TooManyRequestsError,
    UnauthorizedError,
    ValidationError,
} from "infra/errors.js";

// Equivalente, para Route Handlers do App Router, ao `controller.errorHandlers` do clone-tabnews (que usava
// next-connect no Pages Router). Envolva cada handler exportado:
//
//   export const GET = controller.handle(async (request, { params }) => {
//       const { groupId } = await params;
//       return Response.json({ ... });
//   });
//
// Métodos não exportados pelo route.js já recebem 405 do próprio Next.js.

// Mantenha em sincronia com models/authentication.js (SESSION_COOKIE_NAME). Repetido aqui para o controller não
// depender do model de autenticação (e, por tabela, do banco).
const SESSION_COOKIE_NAME = "pauta_session";

const EXPOSED_ERRORS = [ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, TooManyRequestsError, ServiceError];

function handle(handler) {
    return async function routeHandler(request, context) {
        try {
            assertSameOrigin(request);
            return await handler(request, context);
        } catch (error) {
            return errorResponse(error, request);
        }
    };
}

// Proteção contra CSRF, além do cookie `sameSite=lax`: requisições que alteram dados (POST, PUT, PATCH, DELETE) vindas
// de um navegador trazem o header `Origin`, que precisa ser o próprio app. Isso fecha o caso que o `sameSite` não
// cobre (um site irmão no mesmo domínio). Sem `Origin` (curl, testes, o cron da Vercel), segue: um site malicioso não
// consegue fazer o navegador omitir o header nesses métodos.
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function assertSameOrigin(request) {
    if (!request?.method || SAFE_METHODS.has(request.method)) return;

    const origin = request.headers.get("origin");
    if (!origin) return;

    let originHost;
    try {
        originHost = new URL(origin).host;
    } catch {
        originHost = null; // inclui "null" (sandbox, redirecionamentos entre origens)
    }

    if (!originHost || !allowedHosts(request).has(originHost)) {
        throw new ForbiddenError({
            message: "Requisição recusada: origem não permitida.",
            action: "Faça a ação pelo próprio site do Pauta.",
        });
    }
}

function allowedHosts(request) {
    const hosts = new Set();
    for (const header of ["x-forwarded-host", "host"]) {
        const value = request.headers.get(header);
        if (value) hosts.add(value.split(",")[0].trim());
    }
    if (process.env.APP_URL) {
        try {
            hosts.add(new URL(process.env.APP_URL).host);
        } catch {
            // APP_URL inválida: vale só o host da requisição.
        }
    }
    return hosts;
}

function errorResponse(error, request) {
    if (EXPOSED_ERRORS.some((ErrorClass) => error instanceof ErrorClass)) {
        // ServiceError indica infra fora do ar: além de responder, registra a causa real para investigar.
        if (error instanceof ServiceError) console.error(error);

        const response = NextResponse.json(error, { status: error.statusCode });

        if (error instanceof TooManyRequestsError && error.retryAfterSeconds) {
            response.headers.set("Retry-After", String(error.retryAfterSeconds));
        }

        // Sessão inválida ou expirada: apaga o cookie para o navegador não continuar mandando.
        if (error instanceof UnauthorizedError && hasSessionCookie(request)) {
            clearSessionCookie(response);
        }

        return response;
    }

    const publicError = new InternalServerError({ cause: error });
    console.error(publicError);
    return NextResponse.json(publicError, { status: publicError.statusCode });
}

function hasSessionCookie(request) {
    if (!request) return false;
    if (request.cookies?.has) return request.cookies.has(SESSION_COOKIE_NAME);
    return (request.headers?.get("cookie") || "").includes(`${SESSION_COOKIE_NAME}=`);
}

function clearSessionCookie(response) {
    response.cookies.set(SESSION_COOKIE_NAME, "", {
        path: "/",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 0,
    });
}

// Lê o corpo JSON da requisição. Corpo vazio vira `{}`; JSON inválido ou que não seja um objeto vira
// ValidationError (400) em vez de erro 500.
async function readJson(request) {
    const raw = await request.text();
    if (!raw.trim()) return {};

    let body;
    try {
        body = JSON.parse(raw);
    } catch (error) {
        throw new ValidationError({
            message: "O corpo da requisição não é um JSON válido.",
            action: "Envie um objeto JSON no corpo da requisição.",
            cause: error,
        });
    }

    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        throw new ValidationError({
            message: "O corpo da requisição precisa ser um objeto JSON.",
            action: "Envie um objeto JSON no corpo da requisição.",
        });
    }

    return body;
}

const controller = {
    handle,
    errorResponse,
    readJson,
};

export default controller;
