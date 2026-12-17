import { CUSTOM_COLOR_REGEX, randomTagColor } from "lib/tagColors";

describe("cor aleatória de tag", () => {
    test("sempre devolve uma cor #rrggbb que o servidor aceita", () => {
        for (let i = 0; i < 500; i += 1) expect(randomTagColor()).toMatch(CUSTOM_COLOR_REGEX);
    });

    test("nem quase branca nem quase preta", () => {
        const brightness = (hex) => [1, 3, 5].reduce((sum, start) => sum + parseInt(hex.slice(start, start + 2), 16), 0) / 3;
        for (const random of [() => 0, () => 0.5, () => 0.999]) {
            const value = brightness(randomTagColor(random));
            expect(value).toBeGreaterThan(40);
            expect(value).toBeLessThan(215);
        }
    });

    test("depende do sorteio: valores diferentes dão cores diferentes", () => {
        expect(randomTagColor(() => 0)).toBe("#b82e2e");
        expect(randomTagColor(() => 0.5)).not.toBe(randomTagColor(() => 0));
    });
});
