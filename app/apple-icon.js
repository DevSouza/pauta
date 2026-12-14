import { GET } from "./icons/[name]/route.js";

// Ícone da Tela de Início no iPhone/iPad (o iOS não usa os ícones do manifest). É o /icons/maskable: fundo azul até
// a borda, porque o iOS arredonda os cantos sozinho.
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default async function AppleIcon() {
    return GET(null, { params: Promise.resolve({ name: "maskable" }) });
}
