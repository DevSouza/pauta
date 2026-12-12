import nodemailer from "nodemailer";
import { ServiceError } from "infra/errors.js";

// Envio de e-mail com dois transportes, escolhidos por EMAIL_TRANSPORT:
// - "smtp" (desenvolvimento e testes): SMTP para o Mailpit local (http://localhost:8026).
// - "resend" (produção): API HTTP do Resend, com RESEND_API_KEY.
//
// Uso:
//   await email.send({ to: "ana@exemplo.com", subject: "Confirme seu e-mail", text: "...", html: "..." });

let smtpTransporter;

function getSmtpTransporter() {
    if (!smtpTransporter) {
        smtpTransporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT),
            secure: process.env.SMTP_SECURE === "true",
            auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
        });
    }
    return smtpTransporter;
}

async function sendWithSmtp(message) {
    await getSmtpTransporter().sendMail(message);
}

async function sendWithResend({ from, to, subject, text, html }) {
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
    });

    if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`Resend respondeu ${response.status}: ${detail}`);
    }
}

async function send({ to, subject, text, html, from = process.env.EMAIL_FROM }) {
    const message = { from, to, subject, text, html };
    const transport = process.env.EMAIL_TRANSPORT || "smtp";

    try {
        if (transport === "resend") {
            await sendWithResend(message);
        } else {
            await sendWithSmtp(message);
        }
    } catch (error) {
        throw new ServiceError({
            message: "Não foi possível enviar o e-mail.",
            cause: error,
        });
    }
}

// Monta um link absoluto do app (APP_URL) para usar nos e-mails.
function appUrl(path) {
    const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
    return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

const email = {
    send,
    appUrl,
};

export default email;
