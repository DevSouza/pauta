import AuthorizeApp from "components/account/AuthorizeApp";

export const metadata = { title: "Conectar aplicativo" };

export default async function AuthorizePage({ params }) {
    const { authorizationId } = await params;
    return <AuthorizeApp authorizationId={authorizationId} />;
}
