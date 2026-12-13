"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
    { href: "/conta", label: "Perfil" },
    { href: "/conta/seguranca", label: "Segurança" },
    { href: "/conta/conexoes", label: "Conexões" },
    { href: "/conta/excluir", label: "Excluir conta" },
];

// Abas das páginas da conta. Rola na horizontal no celular, sem empurrar a página.
export default function AccountTabs() {
    const pathname = usePathname();

    return (
        <nav aria-label="Seções da conta" className="-mx-1 overflow-x-auto border-b border-border">
            <ul className="flex min-w-max gap-1 px-1">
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
