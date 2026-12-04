"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Archive, ArrowRightLeft, Check, Flag, MoreHorizontal, UserMinus, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { PRIORITY_META } from "./types";

export type Priority = keyof typeof PRIORITY_META;

export type QuickAction =
  | { kind: "priority"; priority: Priority }
  | { kind: "assign-me"; assign: boolean }
  | { kind: "move"; columnId: string }
  | { kind: "archive" };

const MENU_WIDTH = 224;

function Item({
  onSelect,
  children,
  disabled,
  title,
}: {
  onSelect: () => void;
  children: ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      onClick={onSelect}
      className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <p className="px-2.5 pt-2 pb-1 font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wider text-ink-muted uppercase">
      {children}
    </p>
  );
}

/// "⋯" menu on a card: priority, assign myself, move to a column, archive.
/// Rendered in a portal at the button's position so a scrolling column
/// can't clip it. Pointer and click events stop here so using the menu
/// never starts a drag or opens the card.
export function CardQuickActions({
  cardTitle,
  priority,
  assignedToMe,
  canAssignMe,
  currentColumnId,
  columns,
  onAction,
}: {
  cardTitle: string;
  priority: Priority;
  assignedToMe: boolean;
  canAssignMe: boolean;
  currentColumnId: string;
  columns: { id: string; name: string; blockedReason?: string }[];
  onAction: (action: QuickAction) => void;
}) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = position !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    menuRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current!.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8);
    const below = rect.bottom + 4;
    // Flip above the button when there isn't room below.
    const top = below + 360 > window.innerHeight ? Math.max(8, rect.top - 364) : below;
    setPosition({ top, left });
  }

  function select(action: QuickAction) {
    setPosition(null);
    onAction(action);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Actions for "${cardTitle}"`}
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className={cn(
          "rounded p-0.5 text-ink-muted transition-opacity hover:bg-line/60 hover:text-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          open ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100",
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Actions for "${cardTitle}"`}
            style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
            className="fixed z-[60] max-h-[360px] overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-xl motion-safe:animate-fade-in"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <Heading>Priority</Heading>
            {(Object.keys(PRIORITY_META) as Priority[]).map((p) => (
              <Item key={p} onSelect={() => select({ kind: "priority", priority: p })}>
                <Flag className="h-3.5 w-3.5" style={{ color: PRIORITY_META[p].color }} />
                <span className="flex-1">{PRIORITY_META[p].label}</span>
                {p === priority && <Check className="h-3.5 w-3.5 text-accent" aria-label="current" />}
              </Item>
            ))}

            {canAssignMe && (
              <>
                <div className="my-1 border-t border-line" />
                <Item onSelect={() => select({ kind: "assign-me", assign: !assignedToMe })}>
                  {assignedToMe ? <UserMinus className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                  {assignedToMe ? "Unassign me" : "Assign to me"}
                </Item>
              </>
            )}

            <div className="my-1 border-t border-line" />
            <Heading>Move to</Heading>
            {columns.map((c) => (
              <Item
                key={c.id}
                disabled={c.id === currentColumnId || !!c.blockedReason}
                title={c.blockedReason}
                onSelect={() => select({ kind: "move", columnId: c.id })}
              >
                <ArrowRightLeft className="h-3.5 w-3.5 text-ink-muted" />
                <span className="flex-1 truncate">{c.name}</span>
                {c.id === currentColumnId && <span className="text-[11px] text-ink-muted">current</span>}
              </Item>
            ))}

            <div className="my-1 border-t border-line" />
            <Item onSelect={() => select({ kind: "archive" })}>
              <Archive className="h-3.5 w-3.5" />
              Archive
            </Item>
          </div>,
          document.body,
        )}
    </>
  );
}
