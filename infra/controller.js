import { ForbiddenError, InternalServerError, NotFoundError, ServiceError, UnauthorizedError, ValidationError } from "infra/errors.js";

// Equivalente, para Route Handlers do App Router, ao `controller.errorHandlers` do clone-tabnews (que usava
// next-connect no Pages Router). Envolva cada handler exportado:
//
//   export const GET = controller.handle(async (request) => Response.json({ ... }));
//
// Métodos não exportados pelo route.js já recebem 405 do próprio Next.js.

const EXPOSED_ERRORS = [ValidationError, UnauthorizedError, ForbiddenError, NotFoundError, ServiceError];

function handle(handler) {
    return async function routeHandler(request, context) {
        try {
            return await handler(request, context);
        } catch (error) {
            return errorResponse(error);
        }
    };
}

function errorResponse(error) {
    if (EXPOSED_ERRORS.some((ErrorClass) => error instanceof ErrorClass)) {
        // ServiceError indica infra fora do ar: além de responder, registra a causa real para investigar.
        if (error instanceof ServiceError) console.error(error);
        return Response.json(error, { status: error.statusCode });
    }

    const publicError = new InternalServerError({ cause: error });
    console.error(publicError);
    return Response.json(publicError, { status: publicError.statusCode });
}

const controller = {
    handle,
    errorResponse,
};

export default controller;
