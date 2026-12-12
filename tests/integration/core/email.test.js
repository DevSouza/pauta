import email from "infra/email.js";
import orchestrator from "tests/orchestrator.js";

beforeAll(async () => {
    await orchestrator.waitForAllServices();
});

describe("infra/email", () => {
    test("envia por SMTP para o Mailpit e o orchestrator encontra o e-mail e o link", async () => {
        const to = orchestrator.uniqueEmail("destino");
        const link = email.appUrl("/confirmar-email/abc123");

        await email.send({ to, subject: "Teste de e-mail", text: `Abra ${link} para confirmar.`, html: `<p><a href="${link}">Confirmar</a></p>` });

        const received = await orchestrator.getLastEmail(to);
        expect(received.subject).toBe("Teste de e-mail");
        expect(received.to).toEqual([to]);
        expect(received.html).toContain("Confirmar");

        const extracted = orchestrator.extractLink(received.text, "/confirmar-email/");
        expect(extracted).toBe(`${process.env.APP_URL}/confirmar-email/abc123`);
        expect(orchestrator.extractTokenFromLink(extracted)).toBe("abc123");
    });

    test("appUrl monta links absolutos a partir de APP_URL", () => {
        expect(email.appUrl("convites/x")).toBe(`${process.env.APP_URL}/convites/x`);
    });
});
