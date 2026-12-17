// Contas do zoom do visualizador de diagramas. A vista é `translate(x, y) scale(scale)` com origem no canto
// superior esquerdo: um ponto (px, py) do conteúdo aparece em (x + px * scale, y + py * scale) na tela.

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;
// O diagrama ajustado à tela não passa do dobro do tamanho natural: um diagrama pequeno não vira um borrão gigante.
const MAX_FIT_SCALE = 2;

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/** Vista que cabe o conteúdo (width × height) inteiro na área (areaWidth × areaHeight), centralizado. */
export function fitView({ width, height, areaWidth, areaHeight, padding = 24 }) {
    if (!(width > 0 && height > 0 && areaWidth > 0 && areaHeight > 0)) return { scale: 1, x: 0, y: 0 };
    const available = (size) => Math.max(1, size - padding * 2);
    const scale = clamp(Math.min(available(areaWidth) / width, available(areaHeight) / height, MAX_FIT_SCALE), MIN_SCALE, MAX_SCALE);
    return { scale, x: (areaWidth - width * scale) / 2, y: (areaHeight - height * scale) / 2 };
}

/** Multiplica o zoom por `factor` mantendo parado o ponto (originX, originY) da tela: o do cursor ou o centro. */
export function zoomAt(view, factor, originX, originY) {
    const scale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
    const ratio = scale / view.scale;
    return { scale, x: originX - (originX - view.x) * ratio, y: originY - (originY - view.y) * ratio };
}

/** Fator de zoom de um evento de roda (mouse ou pinça do trackpad, que chega como roda com Ctrl). */
export function wheelFactor(deltaY, deltaMode = 0) {
    const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
    return Math.exp(-clamp(pixels, -100, 100) * 0.002);
}
