import Link from "next/link";
import BrandLogo from "components/layout/BrandLogo";
import ColorModeToggle from "components/layout/ColorModeToggle";

export const metadata = { title: "Página não encontrada" };

// 404 de qualquer endereço que não existe no app. As páginas de grupo e discussão tratam o 404 da API por conta
// própria ("Grupo não encontrado").
export default function NotFound() {
    return (
        <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
            <div aria-hidden="true" className="auth-backdrop" />
            <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4">
                <Link href="/" className="group" aria-label="Pauta, página inicial">
                    <BrandLogo />
                </Link>
                <ColorModeToggle />
            </header>
            <main className="flex flex-1 items-center justify-center px-5 pb-16">
                <div className="flex max-w-md flex-col items-center gap-4 text-center">
                    <span className="font-mono text-sm font-semibold text-accent">404</span>
                    <h1 className="text-3xl text-balance">Esta página não existe</h1>
                    <p className="text-muted">O endereço pode estar errado, ou a página foi removida. Confira o link ou volte para os seus grupos.</p>
                    <div className="mt-2 flex flex-wrap justify-center gap-3">
                        <Link href="/grupos" className="btn-primary">
                            Ir para os grupos
                        </Link>
                        <Link href="/" className="btn-secondary">
                            Página inicial
                        </Link>
                    </div>
                </div>
            </main>
        </div>
    );
}
