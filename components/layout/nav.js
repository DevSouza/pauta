import { MailIcon, PeopleIcon, PersonIcon, ShieldLockIcon, TrashIcon } from "@primer/octicons-react";

// Navegação principal do app (cabeçalho no desktop, painel no celular).
export const MAIN_NAV = [
    { href: "/grupos", label: "Grupos", icon: PeopleIcon },
    { href: "/convites", label: "Convites", icon: MailIcon },
    { href: "/lixeira", label: "Lixeira", icon: TrashIcon },
];

// Itens do menu do usuário (o "Sair" é tratado à parte).
export const ACCOUNT_NAV = [
    { href: "/conta", label: "Minha conta", icon: PersonIcon },
    { href: "/conta/seguranca", label: "Segurança", icon: ShieldLockIcon },
];

export function isActive(pathname, href) {
    return pathname === href || pathname?.startsWith(`${href}/`);
}

// Iniciais para o avatar: "Ana Souza" → "AS"; sem nome, usa o username.
export function initials(user) {
    const source = (user?.name || user?.username || "").trim();
    if (!source) return "?";
    const parts = source.split(/\s+/).filter(Boolean);
    const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : source.slice(0, 2);
    return letters.toUpperCase();
}
