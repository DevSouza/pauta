// Erros públicos da API (mesmo padrão do clone-tabnews). Todo erro que chega ao cliente é uma destas classes: o
// `toJSON` define exatamente o que é exposto (nome, mensagem, ação sugerida e status), e a `cause` original fica só
// no log do servidor.

class PublicError extends Error {
    constructor({ name, message, action, statusCode, cause }) {
        super(message, { cause });
        this.name = name;
        this.action = action;
        this.statusCode = statusCode;
    }

    toJSON() {
        return {
            name: this.name,
            message: this.message,
            action: this.action,
            status_code: this.statusCode,
        };
    }
}

export class InternalServerError extends PublicError {
    constructor({ cause, statusCode } = {}) {
        super({
            name: "InternalServerError",
            message: "Um erro interno não esperado aconteceu.",
            action: "Tente novamente. Se o erro continuar, entre em contato com o suporte.",
            statusCode: statusCode || 500,
            cause,
        });
    }
}

export class ServiceError extends PublicError {
    constructor({ cause, message } = {}) {
        super({
            name: "ServiceError",
            message: message || "Serviço indisponível no momento.",
            action: "Verifique se o serviço está disponível.",
            statusCode: 503,
            cause,
        });
    }
}

export class ValidationError extends PublicError {
    constructor({ cause, message, action } = {}) {
        super({
            name: "ValidationError",
            message: message || "Um erro de validação ocorreu.",
            action: action || "Ajuste os dados enviados e tente novamente.",
            statusCode: 400,
            cause,
        });
    }
}

export class UnauthorizedError extends PublicError {
    constructor({ cause, message, action } = {}) {
        super({
            name: "UnauthorizedError",
            message: message || "Usuário não autenticado.",
            action: action || "Faça login novamente para continuar.",
            statusCode: 401,
            cause,
        });
    }
}

export class ForbiddenError extends PublicError {
    constructor({ cause, message, action } = {}) {
        super({
            name: "ForbiddenError",
            message: message || "Acesso negado.",
            action: action || "Verifique se você tem permissão para executar esta ação.",
            statusCode: 403,
            cause,
        });
    }
}

export class NotFoundError extends PublicError {
    constructor({ cause, message, action } = {}) {
        super({
            name: "NotFoundError",
            message: message || "Não foi possível encontrar este recurso no sistema.",
            action: action || "Verifique se os parâmetros enviados na consulta estão certos.",
            statusCode: 404,
            cause,
        });
    }
}

export class MethodNotAllowedError extends PublicError {
    constructor() {
        super({
            name: "MethodNotAllowedError",
            message: "Método não permitido para este endpoint.",
            action: "Verifique se o método HTTP enviado é válido para este endpoint.",
            statusCode: 405,
        });
    }
}

export class TooManyRequestsError extends PublicError {
    constructor({ cause, message, action, retryAfterSeconds } = {}) {
        super({
            name: "TooManyRequestsError",
            message: message || "Muitas tentativas em pouco tempo.",
            action: action || "Aguarde alguns minutos e tente novamente.",
            statusCode: 429,
            cause,
        });
        // Vai no header Retry-After (infra/controller.js), não no corpo.
        this.retryAfterSeconds = retryAfterSeconds;
    }
}
