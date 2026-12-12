import UserAvatar from "components/layout/UserAvatar";

// Nome de quem escreveu, está atribuído etc., no formato público da API ({ id, username, name, deactivated, removed }).
// Contas desativadas e removidas continuam aparecendo, com a indicação ao lado.
//
//   <UserName user={discussion.author} />
//   <UserName user={comment.author} withAvatar />

export function userLabel(user) {
    if (!user) return "Ninguém";
    if (user.removed) return "Usuário removido";
    return user.name || user.username || "Sem nome";
}

export default function UserName({ user, withAvatar = false, avatarSize = "sm", showUsername = false, className = "" }) {
    if (!user) return <span className={`text-muted ${className}`}>Ninguém</span>;

    return (
        <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
            {withAvatar && <UserAvatar user={user.removed ? { name: "?" } : user} size={avatarSize} />}
            <span className={`min-w-0 truncate font-semibold ${user.removed ? "text-muted italic" : "text-fg"}`}>{userLabel(user)}</span>
            {showUsername && user.username && !user.removed && <span className="truncate text-muted">@{user.username}</span>}
            {user.deactivated && !user.removed && (
                <span className="shrink-0 rounded-full border border-border bg-surface-2 px-1.5 text-[11px] font-medium text-muted">
                    conta desativada
                </span>
            )}
        </span>
    );
}
