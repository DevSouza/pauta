// Paleta das tags. A chave é o que fica no banco; a tela (components/tags/TagLabel) escolhe as classes.
export const TAG_COLORS = Object.freeze({
    gray: "Cinza",
    blue: "Azul",
    green: "Verde",
    yellow: "Amarelo",
    orange: "Laranja",
    red: "Vermelho",
    purple: "Roxo",
    pink: "Rosa",
});

// Além da paleta, a tag aceita qualquer cor no formato "#rrggbb".
export const CUSTOM_COLOR_REGEX = /^#[0-9a-f]{6}$/i;

// Cor aleatória para tag nova, em "#rrggbb". Qualquer matiz, mas com saturação e luminosidade médias: nada de quase
// branco ou quase preto, que some nos temas claro e escuro.
export function randomTagColor(random = Math.random) {
    const hue = Math.floor(random() * 360);
    const saturation = 0.6 + random() * 0.25;
    const lightness = 0.45 + random() * 0.1;

    // HSL → RGB (fórmula padrão).
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const channel = (n) => {
        const k = (n + hue / 30) % 12;
        const value = lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        return Math.round(value * 255)
            .toString(16)
            .padStart(2, "0");
    };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
}
