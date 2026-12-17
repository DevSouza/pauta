import DevicePanel from "components/notifications/DevicePanel";
import NotificationPreferencesForm from "components/notifications/NotificationPreferencesForm";

export const metadata = { title: "Notificações" };

export default function NotificationSettingsPage() {
    return (
        <div className="flex flex-col gap-6">
            <NotificationPreferencesForm />
            <DevicePanel />
        </div>
    );
}
