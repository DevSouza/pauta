"use client";

import { SignOutIcon } from "@primer/octicons-react";
import { ActionList, ActionMenu } from "@primer/react";
import { useRouter } from "next/navigation";
import { ACCOUNT_NAV } from "components/layout/nav";
import UserAvatar from "components/layout/UserAvatar";

// Menu do usuário no cabeçalho: nome/username/e-mail, Minha conta, Segurança e Sair.
export default function UserMenu({ user, onLogout }) {
    const router = useRouter();

    if (!user) {
        return <span aria-hidden="true" className="size-8 animate-pulse rounded-full bg-surface-2" />;
    }

    return (
        <ActionMenu>
            <ActionMenu.Anchor>
                <button
                    type="button"
                    aria-label={`Menu da conta de ${user.name || user.username}`}
                    className="flex cursor-pointer items-center gap-2 rounded-full p-0.5 transition hover:ring-2 hover:ring-border-strong"
                >
                    <UserAvatar user={user} />
                </button>
            </ActionMenu.Anchor>
            <ActionMenu.Overlay align="end" width="medium">
                <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                    <UserAvatar user={user} size="lg" />
                    <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-fg">{user.name || user.username}</p>
                        <p className="truncate text-[13px] text-muted">@{user.username}</p>
                        {user.email && <p className="truncate text-xs text-muted">{user.email}</p>}
                    </div>
                </div>
                <ActionList>
                    {ACCOUNT_NAV.map(({ href, label, icon: Icon }) => (
                        <ActionList.Item key={href} onSelect={() => router.push(href)}>
                            <ActionList.LeadingVisual>
                                <Icon />
                            </ActionList.LeadingVisual>
                            {label}
                        </ActionList.Item>
                    ))}
                    <ActionList.Divider />
                    <ActionList.Item variant="danger" onSelect={onLogout}>
                        <ActionList.LeadingVisual>
                            <SignOutIcon />
                        </ActionList.LeadingVisual>
                        Sair
                    </ActionList.Item>
                </ActionList>
            </ActionMenu.Overlay>
        </ActionMenu>
    );
}
