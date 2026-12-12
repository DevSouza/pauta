"use client";

import { MoonIcon, SunIcon } from "@primer/octicons-react";
import { IconButton } from "@primer/react";
import { useSyncExternalStore } from "react";
import { useColorMode } from "hooks/useColorMode";

// O IconButton renderiza o `icon` sem repassar props extras, então a cor própria entra no componente do ícone.
// O sol âmbar (#fbbf24, amber-400) só aparece no tema escuro, onde tem contraste; a lua herda a cor do botão.
function AmberSun(props) {
    return <SunIcon {...props} fill="#fbbf24" />;
}

const subscribe = () => () => {};

export default function ColorModeToggle() {
    const { resolvedMode, toggleColorMode } = useColorMode();
    // O servidor sempre resolve "day"; até montar no cliente, o ícone fica no claro para não divergir na hidratação.
    const mounted = useSyncExternalStore(
        subscribe,
        () => true,
        () => false,
    );
    const isDark = mounted && resolvedMode === "night";
    const label = isDark ? "Mudar para tema claro" : "Mudar para tema escuro";

    return <IconButton aria-label={label} title={label} onClick={toggleColorMode} icon={isDark ? AmberSun : MoonIcon} variant="invisible" />;
}
