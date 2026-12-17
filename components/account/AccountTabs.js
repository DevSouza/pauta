"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
    { href: "/conta", label: "Perfil" },
    { href: "/conta/seguranca", label: "Segurança" },
    { href: "/conta/notificacoes", label: "Notificações" },
    { href: "/conta/conexoes", label: "Conexões" },
    { href: "/conta/excluir", label: "Excluir conta" },
];

// Abas das páginas da conta. Rola na horizontal no celular (sem barra visível), sem empurrar a página.
export default function AccountTabs() {
    const pathname = usePathname();

    return (
        <nav aria-label="Seções da conta" className="-mx-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* A linha de baixo fica na lista (e não no nav): o "-mb-px" da aba ativa cobre a linha sem sair do nav, que
                senão ganharia uma barra de rolagem vertical. */}
            <ul className="flex w-max min-w-full gap-1 border-b border-border px-1">
                {TABS.map((tab) => {
                    const active = pathname === tab.href;
                    return (
                        <li key={tab.href}>
                            <Link
                                href={tab.href}
                                aria-current={active ? "page" : undefined}
                                className={`-mb-px block border-b-2 px-3 py-2.5 text-sm font-semibold transition ${
                                    active ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
                                }`}
                            >
                                {tab.label}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}
