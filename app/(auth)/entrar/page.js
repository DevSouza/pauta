import LoginForm from "components/account/LoginForm";

export const metadata = { title: "Entrar" };

function first(value) {
    return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({ searchParams }) {
    const params = await searchParams;
    return <LoginForm next={first(params.next)} notice={first(params.aviso)} />;
}
