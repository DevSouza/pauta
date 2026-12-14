// Manifest do app instalável (PWA): com ele, Chrome, Edge e Android oferecem "Instalar o Pauta", e o iPhone/iPad abre
// em tela cheia quando adicionado à Tela de Início, que é onde o iOS permite notificações push.
export default function manifest() {
    return {
        id: "/",
        name: "Pauta",
        short_name: "Pauta",
        description: "Toda decisão do time, registrada e com dono.",
        lang: "pt-BR",
        start_url: "/grupos",
        scope: "/",
        display: "standalone",
        background_color: "#f8f8f9",
        theme_color: "#1d4ed8",
        icons: [
            { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
    };
}
