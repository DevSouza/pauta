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
