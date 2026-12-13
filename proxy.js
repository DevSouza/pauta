import { NextResponse } from "next/server";

// Proteção das páginas do app: sem cookie de sessão, manda para /entrar?next=<página pedida>.
// Checa só a **presença** do cookie (o proxy não deve depender de banco nem de módulos compartilhados). A validação
// de verdade acontece na API: com sessão inválida, GET /api/v1/user responde 401 e o app redireciona para o login.

// Mantenha em sincronia com models/authentication.js (SESSION_COOKIE_NAME).
const SESSION_COOKIE_NAME = "pauta_session";

export function proxy(request) {
    const { pathname, search } = request.nextUrl;

    // /convites/[token] abre um convite recebido por e-mail e funciona sem login (a própria página encaminha para
    // entrar ou criar conta). Só a lista /convites exige sessão.
    if (pathname.startsWith("/convites/")) return NextResponse.next();

    if (request.cookies.has(SESSION_COOKIE_NAME)) return NextResponse.next();

    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/entrar";
    loginUrl.search = `?next=${encodeURIComponent(`${pathname}${search}`)}`;
    return NextResponse.redirect(loginUrl);
}

export const config = {
    // "/convites/:path*" casa tanto "/convites" quanto "/convites/abc" (o segundo é liberado acima).
    matcher: ["/grupos/:path*", "/conta/:path*", "/lixeira/:path*", "/convites/:path*", "/notificacoes/:path*", "/autorizar/:path*"],
};
