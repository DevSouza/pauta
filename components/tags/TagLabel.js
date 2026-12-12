// Etiqueta de uma tag. As classes são escritas por extenso para o Tailwind enxergá-las; legíveis nos dois temas.
const STYLES = {
    gray: "bg-zinc-500/12 text-zinc-700 ring-zinc-500/30 dark:text-zinc-300",
    blue: "bg-blue-500/12 text-blue-700 ring-blue-500/30 dark:text-blue-300",
    green: "bg-emerald-500/12 text-emerald-700 ring-emerald-500/30 dark:text-emerald-300",
    yellow: "bg-amber-500/15 text-amber-800 ring-amber-500/35 dark:text-amber-300",
    orange: "bg-orange-500/12 text-orange-700 ring-orange-500/30 dark:text-orange-300",
    red: "bg-red-500/12 text-red-700 ring-red-500/30 dark:text-red-300",
    purple: "bg-violet-500/12 text-violet-700 ring-violet-500/30 dark:text-violet-300",
    pink: "bg-pink-500/12 text-pink-700 ring-pink-500/30 dark:text-pink-300",
};

// Cor escolhida à mão: fundo e borda são a cor diluída; o texto mistura a cor com a do tema, para continuar legível
// no claro e no escuro mesmo com cores muito claras ou muito escuras.
function customStyle(color) {
    return {
        backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`,
        color: `color-mix(in srgb, ${color} 55%, var(--fg))`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 45%, transparent)`,
    };
}

export default function TagLabel({ tag }) {
    const custom = tag.color?.startsWith("#");
    return (
        <span
            style={custom ? customStyle(tag.color) : undefined}
            className={`inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 text-xs font-medium ${custom ? "" : `ring-1 ring-inset ${STYLES[tag.color] ?? STYLES.gray}`}`}
        >
            {tag.name}
        </span>
    );
}

export function TagList({ tags = [], emptyText }) {
    if (tags.length === 0) return emptyText ? <span className="text-muted italic">{emptyText}</span> : null;
    return (
        <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
            {tags.map((tag) => (
                <li key={tag.id} className="flex min-w-0">
                    <TagLabel tag={tag} />
                </li>
            ))}
        </ul>
    );
}
