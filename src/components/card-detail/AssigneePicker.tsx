"use client";

import { useId, useMemo, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContactOption, MemberOption } from "@/components/board/types";

export type AssigneeRef = { userId?: string; contactId?: string };

type Option = { key: string; ref: AssigneeRef; label: string; detail?: string; contact: boolean };

/// Searchable assignee picker: chips for who's assigned (removable), plus a
/// filter box listing everyone else (members first, then external
/// contacts). Keyboard: type to filter, ↑/↓ to move, Enter to add, Backspace
/// on an empty box removes the last chip.
export function AssigneePicker({
  members,
  contacts,
  value,
  onChange,
  disabled,
  placeholder = "Search people and contacts…",
}: {
  members: MemberOption[];
  contacts: ContactOption[];
  value: AssigneeRef[];
  onChange: (next: AssigneeRef[]) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options: Option[] = useMemo(
    () => [
      ...members.map((m) => ({
        key: `u:${m.userId}`,
        ref: { userId: m.userId },
        label: m.fullName ?? m.email,
        detail: m.fullName ? m.email : undefined,
        contact: false,
      })),
      ...contacts.map((c) => ({
        key: `c:${c.id}`,
        ref: { contactId: c.id },
        label: c.name,
        detail: "contact",
        contact: true,
      })),
    ],
    [members, contacts],
  );
  const isSelected = (o: Option) =>
    value.some((v) => (o.ref.userId ? v.userId === o.ref.userId : v.contactId === o.ref.contactId));
  const selected = options.filter(isSelected);
  const q = query.trim().toLowerCase();
  const matches = options.filter(
    (o) => !isSelected(o) && (!q || o.label.toLowerCase().includes(q) || o.detail?.toLowerCase().includes(q)),
  );

  function add(o: Option) {
    onChange([...value, o.ref]);
    setQuery("");
    setActive(0);
  }
  function remove(o: Option) {
    onChange(value.filter((v) => (o.ref.userId ? v.userId !== o.ref.userId : v.contactId !== o.ref.contactId)));
  }

  return (
    <div className="relative">
      <div
        className={cn(
          "flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border border-line bg-surface px-1.5 py-1 focus-within:border-accent",
          disabled && "opacity-60",
        )}
      >
        {selected.map((o) => (
          <span
            key={o.key}
            className={cn(
              "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium text-accent",
              o.contact ? "border-dashed border-accent/60" : "border-accent/40 bg-[#1D5C8A]/10 dark:bg-[#5FB4E0]/22",
            )}
          >
            {o.label}
            {o.contact && <span className="text-ink-muted">(contact)</span>}
            {!disabled && (
              <button
                type="button"
                onClick={() => remove(o)}
                aria-label={`Remove ${o.label}`}
                className="rounded-full p-0.5 hover:bg-accent/15"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-label="Add assignee"
            value={query}
            placeholder={selected.length === 0 ? placeholder : "Add…"}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
              setActive(0);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(true);
                setActive((i) => Math.min(i + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && open && matches[active]) {
                e.preventDefault();
                add(matches[active]);
              } else if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(false);
              } else if (e.key === "Backspace" && !query && selected.length > 0) {
                remove(selected[selected.length - 1]);
              }
            }}
            className="min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm text-ink outline-none placeholder:text-ink-muted"
          />
        )}
      </div>
      {open && !disabled && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-lg"
        >
          {matches.length === 0 ? (
            <li className="px-2.5 py-1.5 text-sm text-ink-muted">
              {options.length === selected.length ? "Everyone is assigned." : "No matches."}
            </li>
          ) : (
            matches.map((o, i) => (
              <li
                key={o.key}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-1.5 text-sm",
                  i === active ? "bg-subtle text-ink" : "text-ink-muted",
                )}
              >
                <span className="truncate">{o.label}</span>
                {o.detail && <span className="shrink-0 text-xs text-ink-muted">{o.detail}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
