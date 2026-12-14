import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Providers from "./providers";
import "./globals.css";

// Mesma tipografia do devsouza.com.br. As variáveis ficam no <html> (e não numa div) porque Dialog e
// Overlay do Primer renderizam em portal direto no <body>, fora de qualquer wrapper.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const grotesk = Space_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-grotesk" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], display: "swap", variable: "--font-jetbrains" });

export const metadata = {
    title: { default: "Pauta", template: "%s · Pauta" },
    description: "Toda decisão do time, registrada e com dono. Discussões em Markdown com status, pessoas atribuídas e diagramas.",
    // App instalado no iPhone/iPad (Tela de Início): abre em tela cheia, com este nome.
    appleWebApp: { capable: true, title: "Pauta", statusBarStyle: "default" },
};

export const viewport = {
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#f8f8f9" },
        { media: "(prefers-color-scheme: dark)", color: "#09090b" },
    ],
};

// Mantenha a chave e os valores "day"/"night" em sincronia com hooks/useColorMode.js.
const STORAGE_KEY = "pauta:color-mode";

// Roda de forma síncrona no <head>, antes do <body> ser pintado, para que os atributos de tema já estejam no <html>
// na primeira pintura. Sem isso, quem usa o tema escuro veria a página "piscar" em claro até o React hidratar.
// hooks/useColorMode.js mantém os atributos em sincronia depois disso e permite alternar o tema.
const COLOR_MODE_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem(${JSON.stringify(STORAGE_KEY)});
    var preference = stored === "day" || stored === "night" ? stored : "auto";
    var systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var resolved = preference === "auto" ? (systemDark ? "night" : "day") : preference;
    var root = document.documentElement;
    root.setAttribute("data-color-mode", resolved === "night" ? "dark" : "light");
    root.style.colorScheme = resolved === "night" ? "dark" : "light";
  } catch (e) {}
})();
`;

export default function RootLayout({ children }) {
    return (
        // Os data-* do servidor são o padrão (claro); o script acima corrige antes da pintura. suppressHydrationWarning
        // vale só para este elemento e evita o aviso de atributo diferente entre servidor e cliente.
        <html
            lang="pt-BR"
            className={`${inter.variable} ${grotesk.variable} ${jetbrains.variable}`}
            data-color-mode="light"
            data-light-theme="light"
            data-dark-theme="dark"
            suppressHydrationWarning
        >
            <head>
                <script dangerouslySetInnerHTML={{ __html: COLOR_MODE_SCRIPT }} />
            </head>
            <body>
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}
