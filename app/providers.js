"use client";

import { BaseStyles } from "@primer/react";
import ServiceWorker from "components/pwa/ServiceWorker";
import { ColorModeProvider } from "hooks/useColorMode";

// Fronteira de client component do App Router: tudo que depende de contexto do Primer (tema, BaseStyles) fica aqui,
// e o app/layout.js continua sendo um server component.
export default function Providers({ children }) {
    return (
        <ColorModeProvider>
            <ServiceWorker />
            <BaseStyles>{children}</BaseStyles>
        </ColorModeProvider>
    );
}
