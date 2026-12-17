import { fitView, MAX_SCALE, MIN_SCALE, wheelFactor, zoomAt } from "lib/diagramZoom";

describe("zoom do diagrama", () => {
    test("ajusta o diagrama à área e centraliza", () => {
        const view = fitView({ width: 1000, height: 500, areaWidth: 548, areaHeight: 1000, padding: 24 });
        expect(view.scale).toBeCloseTo(0.5);
        expect(view.x).toBeCloseTo(24);
        expect(view.y).toBeCloseTo((1000 - 250) / 2);
    });

    test("diagrama pequeno cresce no máximo até o dobro", () => {
        expect(fitView({ width: 100, height: 100, areaWidth: 2000, areaHeight: 2000 }).scale).toBe(2);
    });

    test("medidas inválidas dão a vista neutra", () => {
        expect(fitView({ width: 0, height: 100, areaWidth: 500, areaHeight: 500 })).toEqual({ scale: 1, x: 0, y: 0 });
    });

    test("o ponto sob o cursor não se move", () => {
        const view = { scale: 1.5, x: 40, y: -20 };
        const next = zoomAt(view, 2, 300, 200);
        const contentX = (300 - view.x) / view.scale;
        const contentY = (200 - view.y) / view.scale;
        expect(next.scale).toBe(3);
        expect(next.x + contentX * next.scale).toBeCloseTo(300);
        expect(next.y + contentY * next.scale).toBeCloseTo(200);
    });

    test("o zoom fica entre os limites", () => {
        expect(zoomAt({ scale: 1, x: 0, y: 0 }, 1000, 0, 0).scale).toBe(MAX_SCALE);
        expect(zoomAt({ scale: 1, x: 0, y: 0 }, 0.0001, 0, 0).scale).toBe(MIN_SCALE);
    });

    test("roda para cima aproxima, para baixo afasta", () => {
        expect(wheelFactor(-100)).toBeGreaterThan(1);
        expect(wheelFactor(100)).toBeLessThan(1);
        expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(48, 0));
    });
});
