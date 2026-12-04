"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  Columns3,
  GanttChartSquare,
  Kanban,
  ListTodo,
  Table2,
  Lock,
  Plus,
  Settings2,
  Shapes,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NewTaskDialog, type NewTaskBoard } from "@/components/dashboard/NewTaskDialog";

export type BoardView = "board" | "list" | "backlog" | "calendar" | "timeline" | "settings";

/// Fired after a task is created from the header, so a mounted Board can
/// refresh without waiting for the realtime echo.
export const BOARD_REFRESH_EVENT = "kelbara:board-refresh";

const VIEWS: { key: Exclude<BoardView, "settings">; label: string; path: string; icon: typeof Kanban }[] = [
  { key: "board", label: "Board", path: "", icon: Kanban },
  { key: "list", label: "List", path: "/list", icon: Table2 },
  { key: "backlog", label: "Backlog", path: "/backlog", icon: ListTodo },
  { key: "calendar", label: "Calendar", path: "/calendar", icon: CalendarDays },
  { key: "timeline", label: "Timeline", path: "/timeline", icon: GanttChartSquare },
];

const SETTINGS_SECTIONS = [
  { anchor: "access", label: "Access", icon: Lock },
  { anchor: "columns", label: "Columns", icon: Columns3 },
  { anchor: "card-types", label: "Card types", icon: Shapes },
  { anchor: "custom-fields", label: "Custom fields", icon: SlidersHorizontal },
  { anchor: "automations", label: "Automations", icon: Zap },
  { anchor: "archived", label: "Archived cards", icon: Archive },
];

function SettingsMenu({ base, active }: { base: string; active: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-subtle",
          active && "border-accent/50 text-accent",
        )}
      >
        <Settings2 className="h-4 w-4" />
        Settings
        <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 w-52 rounded-md border border-line bg-surface p-1 shadow-lg motion-safe:animate-fade-in"
        >
          {SETTINGS_SECTIONS.map(({ anchor, label, icon: Icon }) => (
            <Link
              key={anchor}
              role="menuitem"
              href={`${base}/settings#${anchor}`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-ink hover:bg-subtle"
            >
              <Icon className="h-3.5 w-3.5 text-ink-muted" />
              {label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/// One header for every board page: name, description, view tabs,
/// settings menu, and "New task". A List tab arrives with the List view
/// (roadmap 2.1); until then Backlog is the tabular view.
export function BoardHeader({
  orgSlug,
  board,
  view,
  actions,
}: {
  orgSlug: string;
  board: NewTaskBoard & {
    description?: string | null;
    visibility?: "WORKSPACE" | "RESTRICTED";
    access?: { canEdit: boolean };
  };
  view: BoardView;
  actions?: ReactNode;
}) {
  const [creating, setCreating] = useState(false);
  const base = `/w/${orgSlug}/boards/${board.id}`;

  return (
    <header className="mb-5 border-b border-line">
      <div className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="h-5 w-px shrink-0 bg-accent" />
            <h1 className="truncate text-xl font-semibold text-ink" title={board.name}>
              {board.name}
            </h1>
            {board.visibility === "RESTRICTED" && (
              <span
                className="flex shrink-0 items-center gap-1 rounded bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-muted"
                title="Only board members and workspace admins can see this board"
              >
                <Lock className="h-3 w-3" /> Restricted
              </span>
            )}
            {board.access && !board.access.canEdit && (
              <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-xs font-medium text-ink-muted">View only</span>
            )}
          </div>
          {board.description && <p className="mt-1 pl-[13px] text-sm text-ink-muted">{board.description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {actions}
          <SettingsMenu base={base} active={view === "settings"} />
          {board.access?.canEdit !== false && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" />
              New task
            </Button>
          )}
        </div>
      </div>

      <nav aria-label="Board views" className="thin-scrollbar -mb-px flex gap-1 overflow-x-auto">
        {VIEWS.map(({ key, label, path, icon: Icon }) => {
          const current = view === key;
          return (
            <Link
              key={key}
              href={`${base}${path}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                current ? "border-accent text-ink" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      {creating && (
        <NewTaskDialog
          orgSlug={orgSlug}
          boards={[board]}
          onClose={() => setCreating(false)}
          onCreated={() => window.dispatchEvent(new Event(BOARD_REFRESH_EVENT))}
        />
      )}
    </header>
  );
}
