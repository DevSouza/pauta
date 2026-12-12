"use client";

import { Label } from "@primer/react";

// Papéis de um membro no grupo, na ordem crescente de permissão (proposta.md, seção 4). Os valores são os mesmos
// guardados no banco (`memberships.role`).
export const ROLES = ["reader", "commenter", "writer", "admin"];

export const ROLE_NAMES = {
    reader: "Leitor",
    commenter: "Comentarista",
    writer: "Escritor",
    admin: "Administrador",
};

export const ROLE_DESCRIPTIONS = {
    reader: "Acompanha as discussões.",
    commenter: "Comenta e pode ser responsável por discussões.",
    writer: "Abre discussões e cuida das próprias.",
    admin: "Gerencia membros, convites e o grupo.",
};

const VARIANTS = {
    reader: "secondary",
    commenter: "attention",
    writer: "success",
    admin: "accent",
};

// true quando `role` tem pelo menos as permissões de `minRole` (papéis cumulativos).
export function hasRole(role, minRole) {
    return ROLES.indexOf(role) >= ROLES.indexOf(minRole) && ROLES.includes(role);
}

/**
 *   <RoleLabel role="admin" />
 */
export default function RoleLabel({ role, size = "small", className = "" }) {
    return (
        <Label variant={VARIANTS[role] ?? "secondary"} size={size} className={className}>
            {ROLE_NAMES[role] ?? role}
        </Label>
    );
}
