import ResetPasswordForm from "components/account/ResetPasswordForm";

export const metadata = { title: "Criar nova senha" };

export default async function ResetPasswordPage({ params }) {
    const { token } = await params;
    return <ResetPasswordForm token={token} />;
}
