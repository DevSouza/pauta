// Datas "AAAA-MM-DD" (sem hora nem fuso): formatadas direto do texto para não mudar de dia conforme o fuso.
export function formatDate(value) {
    return value ? value.split("-").reverse().join("/") : "";
}

export function formatPeriod(start, end) {
    if (start && end) return `${formatDate(start)} a ${formatDate(end)}`;
    if (start) return `início em ${formatDate(start)}`;
    if (end) return `término em ${formatDate(end)}`;
    return "";
}
