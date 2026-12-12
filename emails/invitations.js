// E-mail de convite para um grupo. Sempre com `text` (os testes extraem o link dele) e `html`.

const ROLE_LABELS = {
    reader: "Leitor",
    commenter: "Comentarista",
    writer: "Escritor",
    admin: "Administrador",
};

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function formatDate(date) {
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(date));
}

export function invitationEmail({ groupName, inviterName, role, link, expiresAt }) {
    const roleLabel = ROLE_LABELS[role] ?? role;
    const expires = formatDate(expiresAt);

    const subject = `${inviterName} convidou você para o grupo "${groupName}" no Pauta`;

    const text = [
        `${inviterName} convidou você para participar do grupo "${groupName}" no Pauta como ${roleLabel}.`,
        "",
        "Para aceitar ou recusar o convite, abra o link:",
        link,
        "",
        `O convite vale até ${expires}. Se você ainda não tem conta, crie uma com este mesmo e-mail.`,
        "",
        "Se você não esperava este convite, pode ignorar este e-mail.",
    ].join("\n");

    const html = `
<div style="font-family: Inter, Arial, sans-serif; font-size: 15px; line-height: 1.6; color: #27272a; max-width: 520px;">
  <p><strong>${escapeHtml(inviterName)}</strong> convidou você para participar do grupo
     <strong>${escapeHtml(groupName)}</strong> no Pauta como <strong>${escapeHtml(roleLabel)}</strong>.</p>
  <p>
    <a href="${escapeHtml(link)}"
       style="display: inline-block; background: #1d4ed8; color: #ffffff; padding: 10px 18px; border-radius: 999px; text-decoration: none; font-weight: 600;">
      Ver convite
    </a>
  </p>
  <p style="color: #52525b; font-size: 13px;">
    O convite vale até ${escapeHtml(expires)}. Se você ainda não tem conta, crie uma com este mesmo e-mail.<br>
    Se o botão não funcionar, copie este endereço: ${escapeHtml(link)}
  </p>
  <p style="color: #52525b; font-size: 13px;">Se você não esperava este convite, pode ignorar este e-mail.</p>
</div>`;

    return { subject, text, html };
}
