"use client";

import { useEffect } from "react";
import { captureInstallPrompt, registerServiceWorker } from "lib/pwa";

// Registra o service worker (public/sw.js) e guarda o convite de instalação do navegador. Montado uma vez, em
// app/providers.js, para valer em todas as páginas (inclusive a landing, de onde dá para instalar).
export default function ServiceWorker() {
    useEffect(() => {
        const stop = captureInstallPrompt();
        registerServiceWorker().catch((error) => console.error("Não foi possível registrar o service worker.", error));
        return stop;
    }, []);

    return null;
}
