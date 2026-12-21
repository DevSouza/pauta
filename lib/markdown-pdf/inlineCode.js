// O pdfmake só desenha o fundo de um trecho de texto como retângulo (`background`) e não tem opção de cantos
// arredondados. Para o código em linha ficar "redondinho" como na página, trocamos o `rect` do PDFKit por um
// retângulo arredondado, só quando a cor de preenchimento é a do código em linha (`color`). Todo o resto (tabelas,
// blocos de código) segue como estava. O ajuste vale para o PDFDocument do pdfmake daquele `pdfMake` e é feito uma vez.

const PATCHED = Symbol.for("pauta.pdfInlineCodeRounded");

export async function roundInlineCodeBackground(pdfMake, color) {
    // O PDFDocument do pdfmake não é exportado: pegamos a classe por uma instância de um documento descartável.
    const probe = await pdfMake.createPdf({ content: [""] }).pdfDocumentPromise;
    const prototype = Object.getPrototypeOf(probe);
    if (prototype[PATCHED]) return;
    prototype[PATCHED] = color;

    const { fillColor, rect } = prototype;
    prototype.fillColor = function patchedFillColor(value, opacity) {
        this._pautaFill = value;
        return fillColor.call(this, value, opacity);
    };
    prototype.rect = function patchedRect(x, y, width, height) {
        if (this._pautaFill !== color) return rect.call(this, x, y, width, height);
        // A caixa do pdfmake ocupa a altura toda da linha: encolhe um pouco em cima e embaixo. O respiro dos lados vem
        // dos espaços fixos que o conversor põe nas pontas do texto (lib/markdown-pdf/convert.js).
        const padX = 0;
        const insetY = height * 0.08;
        const boxHeight = height - insetY * 2;
        return this.roundedRect(x - padX, y + insetY, width + padX * 2, boxHeight, Math.min(4, boxHeight / 2));
    };
}
