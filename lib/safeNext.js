// Destino seguro para o parâmetro `?next=` (login, cadastro, confirmação de e-mail). Só aceita caminhos internos:
// começa com "/" e não com "//" nem "/\" (que o navegador trataria como outro domínio). Qualquer outra coisa — URL
// absoluta, "javascript:", texto vazio — vira o `fallback`. Evita open redirect.
//
//   router.replace(safeNext(searchParams.get("next")));

export const DEFAULT_NEXT = "/grupos";

export function safeNext(value, fallback = DEFAULT_NEXT) {
    if (typeof value !== "string") return fallback;
    const candidate = value.trim();
    if (!candidate.startsWith("/")) return fallback;
    if (candidate.startsWith("//") || candidate.startsWith("/\\")) return fallback;
    // Caracteres de controle (ex.: quebra de linha) não têm motivo para estar num caminho.
    if ([...candidate].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) return fallback;
    if (candidate.length > 512) return fallback;
    return candidate;
}

// `safeNext` ou `null` quando não há um destino válido (para não propagar `?next=` vazio pelos links).
export function safeNextOrNull(value) {
    return safeNext(value, null);
}

// Acrescenta `?next=` (ou `&next=`) a um caminho só quando há um destino válido.
export function withNext(path, next) {
    const valid = safeNextOrNull(next);
    if (!valid) return path;
    return `${path}${path.includes("?") ? "&" : "?"}next=${encodeURIComponent(valid)}`;
}

export default safeNext;
