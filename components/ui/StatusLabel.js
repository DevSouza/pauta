// Status de uma discussão: "open" (Aberta, verde) ou "closed" (Fechada, neutro). Mesmo visual da landing.
//
//   <StatusLabel status="open" />
//   <StatusLabel status="closed" size="small" />

export const STATUS_NAMES = {
    open: "Aberta",
    closed: "Fechada",
};

const TONES = {
    open: "border-emerald-600/30 bg-emerald-600/12 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/12 dark:text-emerald-400",
    closed: "border-muted/30 bg-muted/12 text-muted",
};

export default function StatusLabel({ status, size = "medium", className = "" }) {
    const tone = TONES[status] ?? TONES.closed;
    const sizing = size === "small" ? "py-px pr-2 pl-1.5 text-[11px]" : "py-0.5 pr-2.5 pl-2 text-xs";

    return (
        <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${tone} ${sizing} ${className}`}
        >
            <span aria-hidden="true" className="size-1.75 rounded-full bg-current" />
            {STATUS_NAMES[status] ?? status}
        </span>
    );
}
