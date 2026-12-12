"use client";

import { useId } from "react";
import { CheckIcon } from "@primer/octicons-react";
import { CUSTOM_COLOR_REGEX, TAG_COLORS } from "lib/tagColors";

// Cor cheia de cada amostra (a etiqueta em si usa tons diluídos, ver TagLabel).
const SWATCHES = {
    gray: "#71717a",
    blue: "#3b82f6",
    green: "#10b981",
    yellow: "#f59e0b",
    orange: "#f97316",
    red: "#ef4444",
    purple: "#8b5cf6",
    pink: "#ec4899",
};

/**
 * Escolha da cor de uma tag: amostras da paleta e um seletor para qualquer outra cor ("#rrggbb").
 * São radios de verdade: dá para navegar pelo teclado com as setas.
 */
export default function ColorPicker({ value, onChange }) {
    const name = useId();
    const custom = CUSTOM_COLOR_REGEX.test(value);

    return (
        <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">Cor da tag</legend>
            <span aria-hidden="true" className="text-[13px] text-muted">
                Cor:
            </span>
            {Object.entries(TAG_COLORS).map(([key, label]) => (
                <label key={key} title={label} className="cursor-pointer">
                    <input type="radio" name={name} value={key} checked={value === key} onChange={() => onChange(key)} className="peer sr-only" />
                    <span className="sr-only">{label}</span>
                    <span
                        aria-hidden="true"
                        style={{ backgroundColor: SWATCHES[key] }}
                        className="grid size-7 place-items-center rounded-full text-white peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-fg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
                    >
                        {value === key && <CheckIcon size={14} />}
                    </span>
                </label>
            ))}
            <label className="ml-1 flex cursor-pointer items-center gap-1.5 text-[13px] text-muted">
                <input
                    type="color"
                    aria-label="Outra cor"
                    value={custom ? value : (SWATCHES[value] ?? SWATCHES.gray)}
                    onChange={(event) => onChange(event.target.value)}
                    className={`h-7 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5 ${custom ? "outline-2 outline-offset-2 outline-fg" : ""}`}
                />
                Outra cor
            </label>
        </fieldset>
    );
}
