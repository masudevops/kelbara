"use client";

import { useId, useState } from "react";
import { Plus, Settings2, Trash2, X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { LabelOption } from "@/components/board/types";

/// Muted palette that keeps white text readable in light and dark mode.
const PALETTE = ["#1D5C8A", "#0F7A5C", "#C1440E", "#9C5A1A", "#6554C0", "#55707D", "#A23B72", "#2B7A78"];

function Chip({ label, onRemove }: { label: LabelOption; onRemove?: () => void }) {
  return (
    <span
      className="flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-white"
      style={{ backgroundColor: label.color }}
    >
      {label.name}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove label ${label.name}`}
          className="rounded p-0.5 hover:bg-black/20"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

/// Labels on a task (BUG-1): assigned chips with remove, a search box that
/// lists the workspace's labels, "Create …" for a new name (with a colour),
/// and, for workspace admins, rename/recolour/delete. Read-only for viewers
/// and archived tasks; the server enforces the same rules.
export function LabelPicker({
  organizationId,
  boardId,
  initialLabels,
  value,
  onChange,
  readOnly,
  isAdmin,
}: {
  organizationId: string;
  boardId: string;
  initialLabels: LabelOption[];
  value: string[];
  onChange: (next: string[]) => void;
  readOnly: boolean;
  isAdmin: boolean;
}) {
  const listId = useId();
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const { data } = trpc.label.list.useQuery({ organizationId });
  const labels: LabelOption[] = data ?? initialLabels;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(PALETTE[0]);
  const [managing, setManaging] = useState(false);
  const refresh = () => utils.label.list.invalidate({ organizationId });
  const create = trpc.label.create.useMutation({
    onSuccess: (label) => {
      refresh();
      if (!value.includes(label.id)) onChange([...value, label.id]);
      setQuery("");
    },
  });
  const update = trpc.label.update.useMutation({ onSuccess: refresh });
  const remove = trpc.label.delete.useMutation({ onSuccess: refresh });

  const assigned = value.map((id) => labels.find((l) => l.id === id)).filter((l): l is LabelOption => !!l);
  const q = query.trim();
  const matches = labels.filter((l) => !value.includes(l.id) && l.name.toLowerCase().includes(q.toLowerCase()));
  const exact = labels.some((l) => l.name.toLowerCase() === q.toLowerCase());

  if (readOnly) {
    return assigned.length > 0 ? (
      <div className="flex flex-wrap gap-1.5">
        {assigned.map((l) => (
          <Chip key={l.id} label={l} />
        ))}
      </div>
    ) : (
      <p className="text-xs text-ink-muted">No labels.</p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface px-1.5 py-1 focus-within:border-accent">
          {assigned.map((l) => (
            <Chip key={l.id} label={l} onRemove={() => onChange(value.filter((id) => id !== l.id))} />
          ))}
          <input
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-label="Add label"
            value={query}
            placeholder={assigned.length === 0 ? "Add or create a label…" : "Add…"}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0] && (exact || !q)) onChange([...value, matches[0].id]);
                else if (q && !exact) create.mutate({ organizationId, boardId, name: q, color });
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(false);
              } else if (e.key === "Backspace" && !query && assigned.length > 0) {
                onChange(value.slice(0, -1));
              }
            }}
            className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        </div>
        {open && (
          <ul
            id={listId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-lg"
          >
            {matches.map((l) => (
              <li
                key={l.id}
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange([...value, l.id]);
                  setQuery("");
                }}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-sm text-ink hover:bg-subtle"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                {l.name}
              </li>
            ))}
            {q && !exact && (
              <li
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault();
                  create.mutate({ organizationId, boardId, name: q, color });
                }}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-sm text-accent hover:bg-subtle"
              >
                <Plus className="h-3.5 w-3.5" /> Create “{q}”
              </li>
            )}
            {matches.length === 0 && (!q || exact) && (
              <li className="px-2.5 py-1.5 text-sm text-ink-muted">
                {labels.length === 0 ? "Type a name to create the first label." : "No more labels. Type to create one."}
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-ink-muted">New label colour</span>
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setColor(c)}
            aria-label={`Colour ${c}`}
            aria-pressed={color === c}
            className={cn("h-4 w-4 rounded-full ring-offset-1 ring-offset-surface", color === c && "ring-2 ring-accent")}
            style={{ backgroundColor: c }}
          />
        ))}
        {isAdmin && labels.length > 0 && (
          <button
            type="button"
            onClick={() => setManaging((v) => !v)}
            aria-expanded={managing}
            className="ml-auto flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
          >
            <Settings2 className="h-3 w-3" /> Manage labels
          </button>
        )}
      </div>
      {create.error && <p className="text-xs text-danger">{create.error.message}</p>}

      {managing && isAdmin && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {labels.map((l) => (
            <li key={l.id} className="flex items-center gap-2 px-2 py-1.5">
              <input
                type="color"
                value={l.color}
                aria-label={`Colour of ${l.name}`}
                onChange={(e) => update.mutate({ labelId: l.id, color: e.target.value.toUpperCase() })}
                className="h-6 w-6 cursor-pointer rounded border border-line bg-transparent"
              />
              <input
                defaultValue={l.name}
                aria-label={`Name of ${l.name}`}
                maxLength={40}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== l.name) update.mutate({ labelId: l.id, name });
                }}
                className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm text-ink hover:border-line focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                aria-label={`Delete label ${l.name}`}
                onClick={async () => {
                  if (
                    await confirm({
                      title: `Delete the "${l.name}" label?`,
                      description: "It's removed from every task in this workspace.",
                      confirmLabel: "Delete",
                    })
                  ) {
                    remove.mutate({ labelId: l.id });
                  }
                }}
                className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          <li className="px-2 py-1 text-xs text-ink-muted">Changes apply to every board in this workspace.</li>
        </ul>
      )}
    </div>
  );
}
