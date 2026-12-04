"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { activeMentionQuery, type MentionTarget } from "@/lib/mentions";

const MAX_OPTIONS = 6;

/// Comment composer with an @mention picker (Epic 19). Works in "@Name"
/// text; the parent turns it into stored tokens with
/// encodeMentions(value, picked) on submit. Typing "@" opens a member
/// list filtered by what follows; ↑/↓ to move, Enter/Tab to pick, Escape
/// to close (without also closing the card panel).
export function MentionInput({
  value,
  onChange,
  picked,
  onPickedChange,
  members,
  onKeyDown,
  className,
  ...inputProps
}: {
  value: string;
  onChange: (value: string) => void;
  picked: MentionTarget[];
  onPickedChange: (picked: MentionTarget[]) => void;
  members: MentionTarget[];
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  "aria-label"?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<{ query: string; start: number } | null>(null);
  const [highlighted, setHighlighted] = useState(0);

  const options = query
    ? members.filter((m) => m.label.toLowerCase().includes(query.query.toLowerCase())).slice(0, MAX_OPTIONS)
    : [];
  const open = options.length > 0;

  function refreshQuery(text: string, caret: number | null) {
    const next = caret === null ? null : activeMentionQuery(text, caret);
    setQuery(next);
    setHighlighted(0);
  }

  function pick(member: MentionTarget) {
    if (!query) return;
    const caret = inputRef.current?.selectionStart ?? value.length;
    const insert = `@${member.label} `;
    const next = value.slice(0, query.start) + insert + value.slice(caret);
    onChange(next);
    if (!picked.some((p) => p.userId === member.userId)) onPickedChange([...picked, member]);
    setQuery(null);
    requestAnimationFrame(() => {
      const pos = query.start + insert.length;
      inputRef.current?.setSelectionRange(pos, pos);
      inputRef.current?.focus();
    });
  }

  return (
    <div className="relative flex-1">
      <Input
        {...inputProps}
        ref={inputRef}
        value={value}
        className={className}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open ? "mention-options" : undefined}
        aria-activedescendant={open ? `mention-option-${highlighted}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          refreshQuery(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) => refreshQuery(value, e.currentTarget.selectionStart)}
        onBlur={() => setTimeout(() => setQuery(null), 120)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setHighlighted((h) => (h + step + options.length) % options.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(options[highlighted]);
              return;
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              setQuery(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
      {open && (
        <ul
          id="mention-options"
          role="listbox"
          className="absolute bottom-full left-0 z-10 mb-1 w-64 overflow-hidden rounded-md border border-line bg-surface py-1 shadow-lg"
        >
          {options.map((m, i) => (
            <li
              key={m.userId}
              id={`mention-option-${i}`}
              role="option"
              aria-selected={i === highlighted}
              onMouseDown={(e) => {
                e.preventDefault(); // keep focus in the input
                pick(m);
              }}
              onMouseEnter={() => setHighlighted(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-ink",
                i === highlighted && "bg-subtle",
              )}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-medium text-white dark:text-[#0B1F2E]">
                {m.label.charAt(0).toUpperCase()}
              </span>
              <span className="truncate">{m.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
