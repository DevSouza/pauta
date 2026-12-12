"use client";

import { useId } from "react";
import { TextInput } from "@primer/react";

// Campos "Início" e "Término" (controlados). `value` = { start_date, end_date } com "" quando vazio.
export default function DateFields({ value, onChange, stacked = false }) {
    const id = useId();
    const fields = [
        { name: "start_date", label: "Início", max: value.end_date || undefined },
        { name: "end_date", label: "Término", min: value.start_date || undefined },
    ];
    return (
        <div className={stacked ? "flex flex-col gap-2" : "flex flex-col gap-3 sm:flex-row"}>
            {fields.map((field) => (
                <label key={field.name} htmlFor={`${id}-${field.name}`} className="flex flex-col gap-1 text-[13px] text-muted">
                    {field.label}
                    <TextInput
                        id={`${id}-${field.name}`}
                        type="date"
                        value={value[field.name]}
                        min={field.min}
                        max={field.max}
                        onChange={(event) => onChange({ ...value, [field.name]: event.target.value })}
                    />
                </label>
            ))}
        </div>
    );
}
