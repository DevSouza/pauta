import { fitSize, svgSize, withFixedSize } from "lib/mermaidImage";

const SVG =
    '<svg id="m" width="100%" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" style="max-width: 400px;" role="graphics-document"><g/></svg>';

describe("svgSize", () => {
    test("lê o tamanho do viewBox", () => {
        expect(svgSize(SVG)).toEqual({ width: 400, height: 200 });
        expect(svgSize('<svg viewBox="-8 -8 120.5 60.25">')).toEqual({ width: 120.5, height: 60.25 });
    });

    test("sem viewBox usa width e height; sem nenhum, null", () => {
        expect(svgSize('<svg width="300" height="150px">')).toEqual({ width: 300, height: 150 });
        expect(svgSize("<svg>")).toBeNull();
    });
});

describe("fitSize", () => {
    test("converte px em pt sem ampliar", () => {
        expect(fitSize({ width: 400, height: 200 })).toEqual({ width: 300, height: 150 });
    });

    test("reduz mantendo a proporção quando passa da largura ou da altura da página", () => {
        const wide = fitSize({ width: 1400, height: 700 });
        expect(wide.width).toBeCloseTo(515);
        expect(wide.height).toBeCloseTo(257.5);
        const tall = fitSize({ width: 400, height: 2000 });
        expect(tall.height).toBeCloseTo(680);
        expect(tall.width).toBeCloseTo(136);
    });
});

describe("withFixedSize", () => {
    test("troca width/height/style do <svg> por um tamanho fixo e garante o xmlns", () => {
        const fixed = withFixedSize(SVG, { width: 400, height: 200 });
        expect(fixed).toMatch(
            /^<svg id="m" xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 400 200" role="graphics-document" width="400" height="200">/,
        );
        expect(fixed).not.toContain("max-width");
        expect(withFixedSize("<svg viewBox='0 0 1 1'><g/></svg>", { width: 1, height: 1 })).toContain('xmlns="http://www.w3.org/2000/svg"');
    });
});
