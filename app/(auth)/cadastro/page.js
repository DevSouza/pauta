import SignupForm from "components/account/SignupForm";

export const metadata = { title: "Criar conta" };

function first(value) {
    return Array.isArray(value) ? value[0] : value;
}

// `?email=` pré-preenche o e-mail (ex.: vindo de um convite); `?next=` volta para a página de origem depois de
// confirmar o e-mail e entrar.
export default async function SignupPage({ searchParams }) {
    const params = await searchParams;
    const email = first(params.email);
    return <SignupForm next={first(params.next)} defaultEmail={typeof email === "string" ? email.slice(0, 254) : ""} />;
}
