// Cliente HTTP do front-end para a API do Pauta (/api/v1). Envia e recebe JSON, inclui o cookie de sessão e
// transforma respostas de erro no formato público da API ({ name, message, action, status_code }) em `ApiError`.
//
//   const group = await api("/api/v1/groups", { method: "POST", body: { name } });
//   const { data } = useSWR("/api/v1/groups", fetcher);

export class ApiError extends Error {
    constructor({ name = "ApiError", message, action, statusCode = 0, body, cause } = {}) {
        super(message || "Algo deu errado.", { cause });
        this.name = name;
        this.action = action;
        this.statusCode = statusCode;
        this.body = body;
    }
}

const NETWORK_ERROR = {
    name: "NetworkError",
    message: "Não foi possível falar com o servidor.",
    action: "Verifique sua conexão e tente novamente.",
};

async function readBody(response) {
    if (response.status === 204) return null;
    const text = await response.text();
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

export async function api(path, { method = "GET", body, headers, signal } = {}) {
    let response;

    try {
        response = await fetch(path, {
            method,
            credentials: "same-origin",
            signal,
            headers: {
                Accept: "application/json",
                ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
                ...headers,
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    } catch (error) {
        if (error?.name === "AbortError") throw error;
        throw new ApiError({ ...NETWORK_ERROR, cause: error });
    }

    const data = await readBody(response);

    if (!response.ok) {
        const isPublicError = data && typeof data === "object" && typeof data.message === "string";
        throw new ApiError({
            name: isPublicError ? data.name : "ApiError",
            message: isPublicError ? data.message : `O servidor respondeu com erro (${response.status}).`,
            action: isPublicError ? data.action : "Tente novamente em alguns instantes.",
            statusCode: response.status,
            body: data,
        });
    }

    return data;
}

// Fetcher padrão do SWR: `useSWR("/api/v1/...", fetcher)`.
export const fetcher = (path) => api(path);

// Mensagem amigável para qualquer erro (ApiError, Error comum ou texto).
export function getErrorMessage(error) {
    if (!error) return null;
    if (typeof error === "string") return { message: error };
    return {
        message: error.message || "Algo deu errado.",
        action: error.action,
    };
}
