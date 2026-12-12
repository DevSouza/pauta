"use client";

import { Blankslate } from "@primer/react/experimental";

/**
 * Estado vazio de listas (nenhum grupo, nenhuma discussão, lixeira vazia...).
 *
 *   <EmptyState
 *       icon={CommentDiscussionIcon}
 *       title="Nenhuma discussão ainda"
 *       description="Abra a primeira discussão do grupo."
 *       primaryAction={{ label: "Nova discussão", href: "/grupos/1/discussoes/nova" }}
 *   />
 *
 * `primaryAction`: `{ label, href }` (link) ou `{ label, onClick }` (botão). `secondaryAction`: `{ label, href }`.
 * Para outros conteúdos, passe `children`.
 */
export default function EmptyState({ icon: Icon, title, description, primaryAction, secondaryAction, children, border = true }) {
    return (
        <Blankslate border={border} spacious>
            {Icon && (
                <Blankslate.Visual>
                    <Icon size={24} />
                </Blankslate.Visual>
            )}
            <Blankslate.Heading as="h2">{title}</Blankslate.Heading>
            {description && <Blankslate.Description>{description}</Blankslate.Description>}
            {primaryAction &&
                (primaryAction.href ? (
                    <Blankslate.PrimaryAction href={primaryAction.href}>{primaryAction.label}</Blankslate.PrimaryAction>
                ) : (
                    <Blankslate.PrimaryAction onClick={primaryAction.onClick}>{primaryAction.label}</Blankslate.PrimaryAction>
                ))}
            {secondaryAction && <Blankslate.SecondaryAction href={secondaryAction.href}>{secondaryAction.label}</Blankslate.SecondaryAction>}
            {children}
        </Blankslate>
    );
}
