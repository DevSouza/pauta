"use client";

import { createContext, useContext } from "react";

// Caixinhas das listas de tarefas. O <li> informa a linha do texto; o <input> usa o que o MarkdownView fornece.
export const TaskControlContext = createContext(null); // { toggle(line, checked), pending: { line, checked } | null }
const TaskLineContext = createContext(null);

export function TaskItem({ node, children, ...props }) {
    const isTask = props.className?.includes("task-list-item");
    return (
        <li {...props}>
            <TaskLineContext.Provider value={isTask ? node?.position?.start.line : null}>{children}</TaskLineContext.Provider>
        </li>
    );
}

export function TaskCheckbox({ node, checked, disabled, ...props }) {
    const control = useContext(TaskControlContext);
    const line = useContext(TaskLineContext);
    if (props.type !== "checkbox" || !control || !line) return <input {...props} checked={checked} disabled={disabled} readOnly />;

    const pending = control.pending?.line === line ? control.pending : null;
    return (
        <input
            {...props}
            checked={pending ? pending.checked : Boolean(checked)}
            disabled={Boolean(control.pending)}
            aria-label={checked ? "Desmarcar tarefa" : "Marcar tarefa"}
            className="size-4 cursor-pointer accent-brand disabled:cursor-wait"
            onChange={(event) => control.toggle(line, event.target.checked)}
        />
    );
}
