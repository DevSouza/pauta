import AccountTabs from "components/account/AccountTabs";
import PageHeader from "components/ui/PageHeader";

// Páginas da conta: cabeçalho e abas comuns.
export default function AccountLayout({ children }) {
    return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
            <PageHeader title="Minha conta" description="Seus dados, sua segurança, suas notificações e a exclusão da conta." />
            <AccountTabs />
            {children}
        </div>
    );
}
