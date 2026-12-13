"use client";

import { useState } from "react";
import { Button } from "@primer/react";
import DateFields from "components/discussions/DateFields";
import { TagList } from "components/tags/TagLabel";
import TagMenu from "components/tags/TagMenu";
import { formatDate } from "lib/dates";

// Blocos "Tags" e "Datas" do painel lateral. `canManage` = permissions.can_assign (admin, autor ou atribuído).
export default function DiscussionMeta({ groupId, discussion, canManage, busy, onSaveTags, onSaveDates }) {
    return (
        <>
            <div className="flex flex-col gap-2">
                <div className="flex min-h-7 items-center justify-between gap-2">
                    <span className="eyebrow">Tags</span>
                    {canManage && (
                        <TagMenu
                            groupId={groupId}
                            selectedIds={discussion.tags.map((tag) => tag.id)}
                            loading={busy === "tags"}
                            onChange={onSaveTags}
                        />
                    )}
                </div>
                <TagList tags={discussion.tags} emptyText="Sem tags" />
            </div>
            <div className="flex flex-col gap-2">
                <span className="eyebrow">Datas</span>
                {canManage ? (
                    // key: recomeça com o que está salvo sempre que a discussão muda.
                    <DatesForm key={`${discussion.start_date}|${discussion.end_date}`} discussion={discussion} busy={busy} onSave={onSaveDates} />
                ) : (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                        <dt className="text-muted">Início</dt>
                        <dd>{formatDate(discussion.start_date) || "—"}</dd>
                        <dt className="text-muted">Término</dt>
                        <dd>{formatDate(discussion.end_date) || "—"}</dd>
                    </dl>
                )}
            </div>
        </>
    );
}

function DatesForm({ discussion, busy, onSave }) {
    const saved = { start_date: discussion.start_date ?? "", end_date: discussion.end_date ?? "" };
    const [value, setValue] = useState(saved);
    const changed = value.start_date !== saved.start_date || value.end_date !== saved.end_date;

    return (
        <form
            className="flex flex-col items-start gap-2"
            onSubmit={(event) => {
                event.preventDefault();
                onSave({ start_date: value.start_date || null, end_date: value.end_date || null });
            }}
        >
            <DateFields value={value} onChange={setValue} stacked />
            {changed && (
                <Button type="submit" size="small" loading={busy === "dates"}>
                    Salvar datas
                </Button>
            )}
        </form>
    );
}
