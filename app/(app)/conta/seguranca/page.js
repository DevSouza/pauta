import PasswordChangeForm from "components/account/PasswordChangeForm";
import SessionsList from "components/account/SessionsList";

export const metadata = { title: "Segurança" };

export default function SecurityPage() {
    return (
        <div className="flex flex-col gap-6">
            <PasswordChangeForm />
            <SessionsList />
        </div>
    );
}
