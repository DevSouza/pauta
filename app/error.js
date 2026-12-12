"use client";

import { useEffect } from "react";
import Link from "next/link";

// Erro inesperado ao renderizar uma página (os erros da API já aparecem dentro de cada tela). Oferece tentar de
// novo sem perder a navegação.
export default function GlobalError({ error, reset }) {
    useEffect(() => {
        console.error(error);
    }, [error]);

    return (
        <main className="flex min-h-[60dvh] items-center justify-center px-5 py-16">
            <div className="flex max-w-md flex-col items-center gap-4 text-center">
                <h1 className="text-3xl text-balance">Algo deu errado nesta página</h1>
                <p className="text-muted">Tente de novo. Se o erro continuar, recarregue a página ou volte para os seus grupos.</p>
                <div className="mt-2 flex flex-wrap justify-center gap-3">
                    <button type="button" onClick={() => reset()} className="btn-primary">
                        Tentar de novo
                    </button>
                    <Link href="/grupos" className="btn-secondary">
                        Ir para os grupos
                    </Link>
                </div>
            </div>
        </main>
    );
}
