import controller from "infra/controller.js";
import { InternalServerError, NotFoundError, TooManyRequestsError, UnauthorizedError, ValidationError } from "infra/errors.js";
import { assertUuid, getClientIp, isUuid } from "infra/validation.js";

function jsonRequest(body, headers = {}) {
    return new Request("http://localhost/x", { method: "POST", body, headers });
}

describe("infra/controller", () => {
    test("handle transforma erros públicos na resposta com o status deles", async () => {
        const handler = controller.handle(async () => {
            throw new ValidationError({ message: "Campo inválido." });
        });
        const response = await handler(new Request("http://localhost/x"));
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({
            name: "ValidationError",
            message: "Campo inválido.",
            action: "Ajuste os dados enviados e tente novamente.",
            status_code: 400,
        });
    });

    test("erro inesperado vira 500 sem vazar detalhes", async () => {
        const spy = jest.spyOn(console, "error").mockImplementation(() => {});
        const handler = controller.handle(async () => {
            throw new Error("segredo interno");
        });
        const response = await handler(new Request("http://localhost/x"));
        const body = await response.json();
        expect(response.status).toBe(500);
        expect(body.name).toBe(new InternalServerError().name);
        expect(JSON.stringify(body)).not.toContain("segredo");
        spy.mockRestore();
    });

    test("429 manda Retry-After", async () => {
        const handler = controller.handle(async () => {
            throw new TooManyRequestsError({ retryAfterSeconds: 42 });
        });
        const response = await handler(new Request("http://localhost/x"));
        expect(response.status).toBe(429);
        expect(response.headers.get("retry-after")).toBe("42");
    });

    test("401 apaga o cookie de sessão quando a requisição tinha um", async () => {
        const handler = controller.handle(async () => {
            throw new UnauthorizedError();
        });
        const response = await handler(new Request("http://localhost/x", { headers: { cookie: "pauta_session=velho" } }));
        expect(response.status).toBe(401);
        expect(response.headers.get("set-cookie")).toMatch(/pauta_session=;.*Max-Age=0/i);
    });

    test("readJson aceita objeto, corpo vazio vira {}, e recusa JSON inválido ou não-objeto", async () => {
        expect(await controller.readJson(jsonRequest('{"a":1}'))).toEqual({ a: 1 });
        expect(await controller.readJson(jsonRequest(""))).toEqual({});
        await expect(controller.readJson(jsonRequest("{"))).rejects.toBeInstanceOf(ValidationError);
        await expect(controller.readJson(jsonRequest("[1]"))).rejects.toBeInstanceOf(ValidationError);
        await expect(controller.readJson(jsonRequest("null"))).rejects.toBeInstanceOf(ValidationError);
    });
});

describe("infra/validation", () => {
    test("isUuid e assertUuid", () => {
        expect(isUuid("6f1c2c4e-8b0a-4c8e-9a51-2b7d7f0e3a10")).toBe(true);
        expect(isUuid("abc")).toBe(false);
        expect(() => assertUuid("abc")).toThrow(NotFoundError);
    });

    test("getClientIp prefere x-real-ip, depois o primeiro x-forwarded-for", () => {
        expect(getClientIp(new Request("http://x", { headers: { "x-real-ip": "1.2.3.4", "x-forwarded-for": "5.6.7.8" } }))).toBe("1.2.3.4");
        expect(getClientIp(new Request("http://x", { headers: { "x-forwarded-for": "5.6.7.8, 9.9.9.9" } }))).toBe("5.6.7.8");
        expect(getClientIp(new Request("http://x"))).toBe("unknown");
    });
});
