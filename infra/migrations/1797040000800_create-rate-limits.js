// Contadores de limite de tentativas (models/rateLimit.js): uma linha por chave e janela de tempo.
// A rotina diária apaga as janelas antigas.
export const up = (pgm) => {
    pgm.createTable(
        "rate_limits",
        {
            key: { type: "varchar(200)", notNull: true },
            window_start: { type: "timestamptz", notNull: true },
            count: { type: "integer", notNull: true, default: 1 },
        },
        { constraints: { primaryKey: ["key", "window_start"] } },
    );

    pgm.createIndex("rate_limits", "window_start");
};

export const down = false;
