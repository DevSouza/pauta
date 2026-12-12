// Marca do Pauta: balão de conversa com um "check" (a discussão que vira decisão) + nome em Space Grotesk com o
// ponto em destaque, no mesmo padrão do devsouza.com.br. `size="lg"` é o das telas de autenticação.
const SIZES = {
    md: { mark: "size-8", text: "text-lg" },
    lg: { mark: "size-10", text: "text-2xl" },
};

export function BrandMark({ className = "size-8" }) {
    return (
        <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
            <path
                className="fill-brand"
                d="M7 4h18a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H14l-6.5 5.2c-.7.5-1.5 0-1.5-.8V24a4 4 0 0 1-3-3.9V8a4 4 0 0 1 4-4Z"
            />
            <path d="m10.5 14.2 3.6 3.6 7.4-7.4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

export default function BrandLogo({ size = "md" }) {
    const s = SIZES[size] ?? SIZES.md;
    return (
        <span className="flex items-center gap-2.5">
            <BrandMark className={`${s.mark} shrink-0 transition group-hover:scale-105`} />
            <span className={`font-display ${s.text} font-bold tracking-tight text-fg`}>
                Pauta<span className="text-accent">.</span>
            </span>
        </span>
    );
}
