"use client";

import { ThemeProvider as PrimerThemeProvider } from "@primer/react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

// Mesma chave usada pelo script de app/layout.js.
const STORAGE_KEY = "pauta:color-mode";
const DAY_SCHEME = "light";
const NIGHT_SCHEME = "dark";

const ColorModeContext = createContext(null);

function readStoredPreference() {
    if (typeof window === "undefined") return "auto";
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        return stored === "day" || stored === "night" ? stored : "auto";
    } catch {
        return "auto";
    }
}

function systemPrefersDark() {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);
}

// O <html> é o único portador dos data-* de tema: o ThemeProvider do Primer (abaixo) roda com `contextOnly`, então
// não renderiza uma div própria. Uma div própria seria um bug: o servidor sempre a renderizava como "light"
// e o React não corrige atributos divergentes na hidratação -- depois de recarregar no tema escuro, a div ficava
// clara e redeclarava a paleta clara para tudo dentro dela. O <html> também alcança os portais de Overlay/Dialog do
// Primer, que vão direto para o <body>. O script de app/layout.js define os atributos antes da primeira pintura;
// esta função os mantém em sincronia depois.
function applyToDocument(resolvedMode) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.setAttribute("data-color-mode", resolvedMode === "night" ? "dark" : "light");
    root.setAttribute("data-light-theme", DAY_SCHEME);
    root.setAttribute("data-dark-theme", NIGHT_SCHEME);
    root.style.colorScheme = resolvedMode === "night" ? "dark" : "light";
}

/**
 * Tema claro/escuro do app, construído sobre o sistema de color mode do próprio Primer.
 *
 * O <ThemeProvider colorMode> do Primer só quer um valor resolvido ("day"/"night") -- passar "auto" deixa o DOM sem
 * resolução e quebra o seletor `dark:` do Tailwind. Por isso este hook guarda a preferência do usuário
 * ("day" | "night" | "auto"), resolve "auto" pelo sistema operacional, salva a escolha explícita no localStorage e
 * entrega ao Primer só o valor resolvido.
 */
export function ColorModeProvider({ children }) {
    const [preference, setPreference] = useState(readStoredPreference);
    const [systemDark, setSystemDark] = useState(systemPrefersDark);

    // Acompanha a troca de tema do sistema com a aba aberta, enquanto o usuário não escolher um tema explícito.
    useEffect(() => {
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = (event) => setSystemDark(event.matches);
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
    }, []);

    const resolvedMode = preference === "auto" ? (systemDark ? "night" : "day") : preference;

    useEffect(() => {
        applyToDocument(resolvedMode);
    }, [resolvedMode]);

    const setColorMode = useCallback((next) => {
        setPreference(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // localStorage pode estar indisponível (aba anônima, cota) -- a escolha só não sobrevive ao recarregar.
        }
    }, []);

    const toggleColorMode = useCallback(() => {
        setColorMode(resolvedMode === "night" ? "day" : "night");
    }, [resolvedMode, setColorMode]);

    return (
        <ColorModeContext.Provider value={{ preference, resolvedMode, setColorMode, toggleColorMode }}>
            <PrimerThemeProvider colorMode={resolvedMode} dayScheme={DAY_SCHEME} nightScheme={NIGHT_SCHEME} contextOnly>
                {children}
            </PrimerThemeProvider>
        </ColorModeContext.Provider>
    );
}

export function useColorMode() {
    const context = useContext(ColorModeContext);
    if (!context) {
        throw new Error("useColorMode precisa estar dentro de um ColorModeProvider");
    }
    return context;
}
