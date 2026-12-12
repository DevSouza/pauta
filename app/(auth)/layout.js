import Link from "next/link";
import BrandLogo from "components/layout/BrandLogo";
import ColorModeToggle from "components/layout/ColorModeToggle";

// Layout das telas públicas de autenticação (entrar, cadastro, recuperar senha, confirmar e-mail). As páginas usam
// `components/layout/AuthCard` para o cartão do formulário.
export default function AuthLayout({ children }) {
    return (
        <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
            <div aria-hidden="true" className="auth-backdrop" />
            <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-4">
                <Link href="/" className="group" aria-label="Pauta, página inicial">
                    <BrandLogo size="lg" />
                </Link>
                <ColorModeToggle />
            </header>
            <main className="flex flex-1 items-start justify-center px-5 pt-6 pb-16 sm:items-center sm:pt-0">
                <div className="w-full max-w-md">{children}</div>
            </main>
        </div>
    );
}
