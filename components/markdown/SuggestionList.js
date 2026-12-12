"use client";

import StatusLabel from "components/ui/StatusLabel";

// Lista flutuante do auto-complete. O foco continua no textarea (teclas tratadas em useAutocomplete).
export default function SuggestionList({ id, autocomplete }) {
    const { items, index, trigger, select } = autocomplete;
    return (
        <ul
            id={id}
            role="listbox"
            aria-label={trigger.char === "@" ? "Mencionar pessoa" : "Referenciar discussão"}
            className="absolute z-20 max-h-64 w-[min(300px,100%)] overflow-y-auto rounded-lg border border-border bg-surface p-1 text-sm shadow-lg"
            style={{ top: trigger.top, left: trigger.left }}
        >
            {items.map((item, position) => (
                <li
                    key={item.key}
                    id={`${id}-${position}`}
                    role="option"
                    aria-selected={position === index}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 ${position === index ? "bg-accent/14" : "hover:bg-fg/6"}`}
                    // mousedown + preventDefault: escolher sem tirar o foco do textarea.
                    onMouseDown={(event) => {
                        event.preventDefault();
                        select(item);
                    }}
                >
                    {item.member ? (
                        <>
                            <span className="min-w-0 truncate font-semibold">@{item.member.username}</span>
                            <span className="min-w-0 truncate text-muted">{item.member.name}</span>
                        </>
                    ) : (
                        <>
                            <span className="font-mono text-muted">#{item.discussion.number}</span>
                            <span className="min-w-0 flex-1 truncate">{item.discussion.title}</span>
                            <StatusLabel status={item.discussion.status} size="small" />
                        </>
                    )}
                </li>
            ))}
        </ul>
    );
}
