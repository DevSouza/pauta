"use client";

import { SignOutIcon, ThreeBarsIcon, XIcon } from "@primer/octicons-react";
import { IconButton } from "@primer/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import BrandLogo from "components/layout/BrandLogo";
import NotificationBell from "components/layout/NotificationBell";
import ColorModeToggle from "components/layout/ColorModeToggle";
import { ACCOUNT_NAV, MAIN_NAV, isActive } from "components/layout/nav";
import UserAvatar from "components/layout/UserAvatar";
import UserMenu from "components/layout/UserMenu";

/**
 * Cabeçalho do app autenticado: logo (→ /grupos), navegação principal, tema e menu do usuário. No celular, a
 * navegação e os itens da conta vão para um painel aberto pelo botão de menu.
 */
export default function AppHeader({ user, onLogout }) {
    const pathname = usePathname();
    const [mobileOpen, setMobileOpen] = useState(false);
    // Fecha o painel do celular ao trocar de página (ajuste de estado durante a renderização, sem efeito).
    const [lastPathname, setLastPathname] = useState(pathname);
    if (pathname !== lastPathname) {
        setLastPathname(pathname);
        setMobileOpen(false);
    }

    return (
        <header className="sticky top-0 z-40 border-b border-border bg-bg/85 backdrop-blur supports-[backdrop-filter]:bg-bg/75">
            <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-3 px-5">
                <Link href="/grupos" className="group shrink-0" aria-label="Pauta, meus grupos">
                    <BrandLogo />
                </Link>

                <nav aria-label="Principal" className="ml-4 hidden items-center gap-1 md:flex">
                    {MAIN_NAV.map(({ href, label }) => {
                        const active = isActive(pathname, href);
                        return (
                            <Link
                                key={href}
                                href={href}
                                aria-current={active ? "page" : undefined}
                                className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                                    active ? "bg-surface-2 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg"
                                }`}
                            >
                                {label}
                            </Link>
                        );
                    })}
                </nav>

                <div className="ml-auto flex items-center gap-1.5">
                    <NotificationBell />
                    <ColorModeToggle />
                    <div className="hidden md:block">
                        <UserMenu user={user} onLogout={onLogout} />
                    </div>
                    <div className="md:hidden">
                        <IconButton
                            icon={mobileOpen ? XIcon : ThreeBarsIcon}
                            aria-label={mobileOpen ? "Fechar menu" : "Abrir menu"}
                            aria-expanded={mobileOpen}
                            aria-controls="app-mobile-nav"
                            variant="invisible"
                            onClick={() => setMobileOpen((open) => !open)}
                        />
                    </div>
                </div>
            </div>

            {mobileOpen && (
                <nav id="app-mobile-nav" aria-label="Menu" className="border-t border-border bg-bg md:hidden">
                    <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-5 py-3">
                        {user && (
                            <div className="mb-2 flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
                                <UserAvatar user={user} />
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-fg">{user.name || user.username}</p>
                                    <p className="truncate text-[13px] text-muted">@{user.username}</p>
                                </div>
                            </div>
                        )}
                        {[...MAIN_NAV, ...ACCOUNT_NAV].map(({ href, label, icon: Icon }) => {
                            const active = isActive(pathname, href) && !(href === "/conta" && pathname !== "/conta");
                            return (
                                <Link
                                    key={href}
                                    href={href}
                                    aria-current={active ? "page" : undefined}
                                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium ${
                                        active ? "bg-surface-2 text-fg" : "text-fg-soft hover:bg-surface-2"
                                    }`}
                                >
                                    <Icon className="text-muted" />
                                    {label}
                                </Link>
                            );
                        })}
                        <button
                            type="button"
                            onClick={onLogout}
                            className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-red-700 hover:bg-red-600/8 dark:text-red-400"
                        >
                            <SignOutIcon />
                            Sair
                        </button>
                    </div>
                </nav>
            )}
        </header>
    );
}
