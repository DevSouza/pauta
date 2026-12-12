/**
 * Cartão das telas de autenticação (entrar, cadastro, recuperar senha...). Vai dentro de `app/(auth)/layout.js`.
 *
 *   <AuthCard
 *       title="Entrar no Pauta"
 *       description="Use seu e-mail ou username."
 *       footer={<>Não tem conta? <Link href="/cadastro">Criar conta</Link></>}
 *   >
 *       <form>…</form>
 *   </AuthCard>
 */
export default function AuthCard({ title, description, children, footer }) {
    return (
        <div className="flex w-full flex-col gap-4">
            <section className="card flex flex-col gap-6 p-6 sm:p-8">
                {(title || description) && (
                    <header className="flex flex-col gap-1.5">
                        {title && <h1 className="text-2xl leading-tight text-balance">{title}</h1>}
                        {description && <p className="text-[15px] text-muted">{description}</p>}
                    </header>
                )}
                {children}
            </section>
            {footer && <div className="text-center text-sm text-muted [&_a]:font-semibold [&_a]:text-accent hover:[&_a]:underline">{footer}</div>}
        </div>
    );
}
