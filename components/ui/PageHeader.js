import Link from "next/link";

/**
 * Cabeçalho padrão das páginas do app: título, descrição opcional e ações à direita (empilha no celular).
 *
 *   <PageHeader
 *       title="Grupos"
 *       description="Espaços privados onde o time discute e decide."
 *       actions={<Button variant="primary">Novo grupo</Button>}
 *       back={{ href: "/grupos", label: "Grupos" }}
 *   />
 */
export default function PageHeader({ title, description, actions, back, eyebrow, className = "" }) {
    return (
        <header className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`}>
            <div className="flex min-w-0 flex-col gap-1.5">
                {back && (
                    <Link href={back.href} className="w-fit text-sm font-medium text-muted transition hover:text-fg">
                        <span aria-hidden="true">← </span>
                        {back.label}
                    </Link>
                )}
                {eyebrow && <span className="eyebrow text-accent">{eyebrow}</span>}
                <h1 className="text-2xl leading-tight text-balance break-words sm:text-3xl">{title}</h1>
                {description && <p className="max-w-2xl text-[15px] text-muted">{description}</p>}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}
