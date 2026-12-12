import { initials } from "components/layout/nav";

/**
 * Avatar com as iniciais do usuário (o perfil não tem foto; upload fica para a próxima etapa).
 *
 *   <UserAvatar user={user} size="md" />
 */
const SIZES = {
    sm: "size-6 text-[10px]",
    md: "size-8 text-xs",
    lg: "size-10 text-sm",
};

export default function UserAvatar({ user, size = "md", className = "" }) {
    return (
        <span
            aria-hidden="true"
            className={`grid shrink-0 place-items-center rounded-full bg-accent/14 font-semibold text-accent ring-1 ring-accent/20 ring-inset ${SIZES[size] ?? SIZES.md} ${className}`}
        >
            {initials(user)}
        </span>
    );
}
