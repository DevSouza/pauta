// Bloco de configuração da conta: título, descrição e conteúdo num cartão.
export default function Section({ title, description, children, tone = "default" }) {
    return (
        <section className={`card flex flex-col gap-5 p-5 sm:p-6 ${tone === "danger" ? "border-red-500/40" : ""}`}>
            <header className="flex flex-col gap-1">
                <h2 className="text-lg">{title}</h2>
                {description && <p className="text-sm text-muted">{description}</p>}
            </header>
            {children}
        </section>
    );
}
