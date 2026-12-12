"use client";

import Link from "next/link";
import useUser from "hooks/useUser";
import { ArrowRightIcon } from "components/landing/icons";

// Ações de conta da landing. Sem sessão (ou enquanto confere): "Entrar" e "Criar conta". Com sessão: "Ir para os
// grupos". A landing continua estática; só este pedaço consulta GET /api/v1/user, sem redirecionar no 401.
export default function AuthActions({ variant = "header" }) {
    const { user } = useUser({ redirectOnUnauthorized: false });

    if (variant === "hero") {
        if (user) {
            return (
                <Link href="/grupos" className="btn-primary group">
                    Ir para os grupos
                    <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
            );
        }
        return (
            <>
                <Link href="/cadastro" className="btn-primary group">
                    Criar conta
                    <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a href="#como-funciona" className="btn-secondary">
                    Ver como funciona
                </a>
            </>
        );
    }

    if (user) {
        return (
            <Link href="/grupos" className="btn-primary !px-4 !py-2">
                Ir para os grupos
            </Link>
        );
    }

    return (
        <div className="flex items-center gap-1 sm:gap-2">
            <Link href="/entrar" className="rounded-full px-3 py-2 text-sm font-semibold text-fg-soft transition hover:bg-surface-2 hover:text-fg">
                Entrar
            </Link>
            <Link href="/cadastro" className="btn-primary !px-4 !py-2">
                Criar conta
            </Link>
        </div>
    );
}
