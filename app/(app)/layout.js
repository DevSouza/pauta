import AppShell from "components/layout/AppShell";

// Layout das páginas autenticadas (/grupos, /convites, /lixeira, /conta...). A checagem de sessão no cliente fica no
// AppShell; o `proxy.js` (fase 1a) pode redirecionar antes, quando não há cookie de sessão.
export default function AppLayout({ children }) {
    return <AppShell>{children}</AppShell>;
}
