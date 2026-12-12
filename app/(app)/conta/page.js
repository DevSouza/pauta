import EmailChangeForm from "components/account/EmailChangeForm";
import ProfileForm from "components/account/ProfileForm";

export const metadata = { title: "Minha conta" };

export default function AccountPage() {
    return (
        <div className="flex flex-col gap-6">
            <ProfileForm />
            <EmailChangeForm />
        </div>
    );
}
