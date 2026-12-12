import ConfirmEmail from "components/account/ConfirmEmail";

export const metadata = { title: "Confirmar e-mail" };

function first(value) {
    return Array.isArray(value) ? value[0] : value;
}

export default async function ConfirmEmailPage({ params, searchParams }) {
    const { token } = await params;
    const query = await searchParams;
    return <ConfirmEmail token={token} next={first(query.next)} />;
}
