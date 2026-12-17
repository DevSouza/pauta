"use client";

import { IconButton } from "@primer/react";
import { SyncIcon } from "@primer/octicons-react";
import { CUSTOM_COLOR_REGEX, randomTagColor } from "lib/tagColors";

// Cor cheia de cada chave da paleta (lib/tagColors). Tags antigas ainda usam essas chaves:
// o seletor abre já nessa cor.
const PALETTE_HEX = {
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
 * Escolha da cor de uma tag: o seletor de cor do navegador ("#rrggbb") e um botão que sorteia outra cor.
 */
export default function ColorPicker({ value, onChange }) {
    const hex = CUSTOM_COLOR_REGEX.test(value) ? value : (PALETTE_HEX[value] ?? PALETTE_HEX.gray);

    return (
        <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-muted">
                Cor:
                <input
                    type="color"
                    aria-label="Cor da tag"
                    value={hex}
                    onChange={(event) => onChange(event.target.value)}
                    className="h-7 w-10 cursor-pointer rounded border border-border bg-transparent p-0.5"
                />
            </label>
            {/* O aria-label vira a dica (tooltip) do IconButton. */}
            <IconButton icon={SyncIcon} size="small" aria-label="Sortear outra cor" onClick={() => onChange(randomTagColor())} />
        </div>
    );
}
