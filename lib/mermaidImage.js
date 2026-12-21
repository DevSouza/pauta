import { enqueue, loadMermaid } from "lib/mermaidRuntime";

// Desenha um bloco ```mermaid como imagem para o PDF (gancho `renderCode` de lib/markdown-pdf). Só roda no navegador.
//
// O PDF não executa o Mermaid: renderizamos o SVG com ele e transformamos em PNG num <canvas>. Dois cuidados:
// - tema claro e fundo branco, porque o PDF é branco mesmo com o app no modo escuro;
// - `htmlLabels: false`: sem isso os textos vão em <foreignObject>, que o navegador não desenha quando o SVG vira
//   imagem (ficam em branco) e que "contamina" o canvas.
// Qualquer falha (sintaxe errada, navegador sem suporte) devolve `null` e o bloco fica como código no PDF.

const PX_TO_PT = 0.75;
const MAX_WIDTH_PT = 515; // largura útil da página A4 com margens de 40pt
const MAX_HEIGHT_PT = 680; // cabe numa página, com o rodapé
const MAX_CANVAS_PX = 4096;

// Tamanho do desenho em pixels, lido do SVG (viewBox; senão width/height numéricos).
export function svgSize(svg) {
    const tag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? "";
    const viewBox = tag.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i);
    if (viewBox) return { width: Number(viewBox[1]), height: Number(viewBox[2]) };
    const width = tag.match(/\swidth="([\d.]+)(?:px)?"/i);
    const height = tag.match(/\sheight="([\d.]+)(?:px)?"/i);
    return width && height ? { width: Number(width[1]), height: Number(height[1]) } : null;
}

// Tamanho no PDF (pontos): o do desenho, reduzido (nunca ampliado) para caber na página.
export function fitSize({ width, height }) {
    const natural = { width: width * PX_TO_PT, height: height * PX_TO_PT };
    const scale = Math.min(1, MAX_WIDTH_PT / natural.width, MAX_HEIGHT_PT / natural.height);
    return { width: natural.width * scale, height: natural.height * scale };
}

// Dá tamanho fixo ao <svg> (o Mermaid usa width="100%" + max-width, que não serve para virar imagem).
export function withFixedSize(svg, { width, height }) {
    return svg.replace(/<svg\b[^>]*>/i, (tag) => {
        const cleaned = tag.replace(/\s(?:width|height|style)="[^"]*"/gi, "").replace(/>$/, "");
        const xmlns = /\sxmlns=/i.test(cleaned) ? "" : ' xmlns="http://www.w3.org/2000/svg"';
        return `${cleaned}${xmlns} width="${width}" height="${height}">`;
    });
}

async function toPng(svg, { width, height }) {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withFixedSize(svg, { width, height }))}`;
    await image.decode();

    const scale = Math.min(2, MAX_CANVAS_PX / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
}

let counter = 0;

export async function renderMermaidImage(code) {
    const id = `mermaid-pdf-${(counter += 1)}`;
    try {
        const svg = await enqueue(async () => {
            const mermaid = await loadMermaid();
            mermaid.initialize({
                startOnLoad: false,
                securityLevel: "strict",
                theme: "default",
                htmlLabels: false,
                flowchart: { htmlLabels: false },
                fontFamily: "Arial, Helvetica, sans-serif",
            });
            return (await mermaid.render(id, code)).svg;
        });
        const size = svgSize(svg);
        if (!size) return null;
        const fitted = fitSize(size);
        return { image: await toPng(svg, size), ...fitted };
    } catch {
        // Em erro, o Mermaid deixa um elemento temporário solto no <body>.
        document.getElementById(`d${id}`)?.remove();
        document.getElementById(id)?.remove();
        return null;
    }
}

// Gancho `renderCode` da lib markdown-pdf: só os blocos ```mermaid viram imagem.
export function renderMermaidBlock(node) {
    return node.lang === "mermaid" ? renderMermaidImage(node.value) : null;
}
