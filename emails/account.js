import email from "infra/email.js";
import { withNext } from "lib/safeNext.js";

// E-mails da conta (cadastro, confirmação, recuperação de senha, troca de e-mail). Sempre texto + HTML simples: os
// testes extraem os links do texto.

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

// HTML mínimo e legível em qualquer cliente de e-mail (sem CSS externo).
function layout({ greeting, paragraphs, button, footer }) {
    const body = paragraphs.map((text) => `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`).join("");
    const action = button
        ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(button.label)}</a></p>
           <p style="margin:0 0 16px;font-size:13px;color:#52525b">Se o botão não funcionar, copie e cole este endereço no navegador:<br><span style="word-break:break-all">${escapeHtml(button.href)}</span></p>`
        : "";
    const foot = footer ? `<p style="margin:24px 0 0;font-size:13px;color:#52525b">${escapeHtml(footer)}</p>` : "";

    return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f8f8f9;font-family:Arial,Helvetica,sans-serif;color:#09090b;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;padding:28px">
<p style="margin:0 0 20px;font-size:20px;font-weight:700">Pauta<span style="color:#1d4ed8">.</span></p>
<p style="margin:0 0 16px">${escapeHtml(greeting)}</p>${body}${action}${foot}
</div></body></html>`;
}

function text({ greeting, paragraphs, button, footer }) {
    return [
        greeting,
        "",
        ...paragraphs.flatMap((paragraph) => [paragraph, ""]),
        button ? `${button.label}: ${button.href}` : null,
        button ? "" : null,
        footer,
    ]
        .filter((line) => line !== null && line !== undefined)
        .join("\n")
        .trim();
}

async function sendTemplate(to, subject, content) {
    await email.send({ to, subject, text: text(content), html: layout(content) });
}

function hello(name) {
    return name ? `Olá, ${name}!` : "Olá!";
}

export async function sendEmailVerification({ to, name, token, next }) {
    const href = email.appUrl(withNext(`/confirmar-email/${token}`, next));
    await sendTemplate(to, "Confirme seu e-mail no Pauta", {
        greeting: hello(name),
        paragraphs: ["Falta só um passo para ativar sua conta no Pauta: confirme que este e-mail é seu.", "O link vale por 48 horas."],
        button: { label: "Confirmar e-mail", href },
        footer: "Se você não criou uma conta no Pauta, ignore este e-mail.",
    });
}

// Alguém tentou criar conta com um e-mail que já está cadastrado. Avisamos o dono em vez de revelar isso na tela.
export async function sendAccountAlreadyExists({ to, name, deactivated }) {
    const paragraphs = deactivated
        ? [
              "Alguém tentou criar uma conta no Pauta com este e-mail, mas ele já pertence a uma conta desativada.",
              "Se foi você, entre com seu e-mail e senha para reativar a conta (é possível em até 30 dias depois da exclusão).",
          ]
        : [
              "Alguém tentou criar uma conta no Pauta com este e-mail, mas você já tem uma conta.",
              "Se foi você, é só entrar. Se esqueceu a senha, peça um link para criar outra.",
          ];
    await sendTemplate(to, "Você já tem uma conta no Pauta", {
        greeting: hello(name),
        paragraphs,
        button: { label: "Entrar no Pauta", href: email.appUrl("/entrar") },
        footer: `Esqueceu a senha? ${email.appUrl("/recuperar-senha")}`,
    });
}

export async function sendPasswordReset({ to, name, token }) {
    await sendTemplate(to, "Crie uma nova senha no Pauta", {
        greeting: hello(name),
        paragraphs: [
            "Recebemos um pedido para criar uma nova senha para a sua conta.",
            "O link vale por 1 hora e só pode ser usado uma vez. Ao trocar a senha, todas as sessões abertas são encerradas.",
        ],
        button: { label: "Criar nova senha", href: email.appUrl(`/redefinir-senha/${token}`) },
        footer: "Se você não pediu isso, ignore este e-mail: sua senha continua a mesma.",
    });
}

export async function sendEmailChangeConfirmation({ to, name, token }) {
    await sendTemplate(to, "Confirme seu novo e-mail no Pauta", {
        greeting: hello(name),
        paragraphs: [
            "Você pediu para usar este endereço na sua conta do Pauta.",
            "Confirme para concluir a troca. O link vale por 24 horas; até lá, o e-mail antigo continua valendo.",
        ],
        button: { label: "Confirmar novo e-mail", href: email.appUrl(`/confirmar-email/${token}`) },
        footer: "Se você não pediu isso, ignore este e-mail.",
    });
}

// Aviso para o endereço antigo: se não foi o dono quem pediu, ele fica sabendo e pode trocar a senha.
export async function sendEmailChangeNotice({ to, name, newEmail }) {
    await sendTemplate(to, "Pedido de troca de e-mail no Pauta", {
        greeting: hello(name),
        paragraphs: [
            `Foi pedida a troca do e-mail da sua conta para ${newEmail}. A troca só acontece quando o novo endereço for confirmado.`,
            "Se não foi você, troque sua senha agora: isso encerra todas as sessões abertas.",
        ],
        button: { label: "Revisar a segurança da conta", href: email.appUrl("/conta/seguranca") },
    });
}

export async function sendPasswordChangedNotice({ to, name }) {
    await sendTemplate(to, "Sua senha do Pauta foi alterada", {
        greeting: hello(name),
        paragraphs: [
            "A senha da sua conta acabou de ser alterada e as outras sessões foram encerradas.",
            "Se não foi você, crie uma nova senha agora.",
        ],
        button: { label: "Criar nova senha", href: email.appUrl("/recuperar-senha") },
    });
}

export async function sendAccountDeactivated({ to, name, reactivationDeadline }) {
    const deadline = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date(reactivationDeadline));
    await sendTemplate(to, "Sua conta do Pauta foi desativada", {
        greeting: hello(name),
        paragraphs: [
            "Sua conta foi desativada. Suas discussões e comentários continuam nos grupos, com a indicação de conta desativada.",
            `Mudou de ideia? Entre com seu e-mail e senha até ${deadline} para reativar a conta e voltar aos seus grupos. Depois dessa data, seus dados pessoais são apagados de vez.`,
        ],
        button: { label: "Reativar minha conta", href: email.appUrl("/entrar") },
    });
}

const accountEmails = {
    sendEmailVerification,
    sendAccountAlreadyExists,
    sendPasswordReset,
    sendEmailChangeConfirmation,
    sendEmailChangeNotice,
    sendPasswordChangedNotice,
    sendAccountDeactivated,
};

export default accountEmails;
