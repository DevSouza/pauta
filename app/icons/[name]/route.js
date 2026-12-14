import { ImageResponse } from "next/og";

// Ícones do app instalado (app/manifest.js) e das notificações push (public/sw.js), gerados no build a partir da
// marca (components/layout/BrandLogo.js):
//   /icons/192, /icons/512  ícone comum (cantos arredondados)
//   /icons/maskable         fundo até a borda, para o Android recortar no formato do aparelho
//   /icons/badge            silhueta do balão em fundo transparente (o Android usa só a transparência)
const BRAND = "#1d4ed8";
const BUBBLE = "M7 4h18a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H14l-6.5 5.2c-.7.5-1.5 0-1.5-.8V24a4 4 0 0 1-3-3.9V8a4 4 0 0 1 4-4Z";
const CHECK = "m10.5 14.2 3.6 3.6 7.4-7.4";

const ICONS = {
    192: { size: 192, radius: 42, mark: 0.62 },
    512: { size: 512, radius: 112, mark: 0.62 },
    maskable: { size: 512, radius: 0, mark: 0.5 },
    badge: { size: 96, badge: true, mark: 0.92 },
};

export const dynamicParams = false;

export function generateStaticParams() {
    return Object.keys(ICONS).map((name) => ({ name }));
}

function Mark({ size, badge }) {
    return (
        <svg width={size} height={size} viewBox="0 0 32 32">
            <path d={BUBBLE} fill="#fff" />
            {!badge && <path d={CHECK} fill="none" stroke={BRAND} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
    );
}

export async function GET(_request, { params }) {
    const { name } = await params;
    const icon = ICONS[name];

    return new ImageResponse(
        <div
            style={{
                width: "100%",
                height: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: icon.badge ? "transparent" : BRAND,
                borderRadius: icon.radius ?? 0,
            }}
        >
            <Mark size={Math.round(icon.size * icon.mark)} badge={icon.badge} />
        </div>,
        { width: icon.size, height: icon.size },
    );
}
