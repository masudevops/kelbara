"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, ArrowUpDown, Ban, Calendar, Kanban, ChevronDown, Hourglass } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDay, isCardOverdue } from "@/lib/dates";
import { MY_WORK_SECTIONS, myWorkSection, type MyWorkSectionId } from "@/lib/myWork";
import { PRIORITY_META } from "./types";

type MyWorkCard = inferRouterOutputs<AppRouter>["card"]["listAssignedToMe"][number];

type SortKey = "dueDate" | "priority" | "board";
/// Roadmap 2.4: what the viewer is to the task.
type Role = "" | "owner" | "collaborator";

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

/// Roadmap 2.7: work grouped by what needs attention first (sign-off,
/// overdue, due today, blocked, upcoming, later, recently completed).
export function MyWorkView({
  organizationId,
  orgSlug,
  initialCards,
}: {
  organizationId: string;
  orgSlug: string;
  initialCards: MyWorkCard[];
}) {
  const router = useRouter();
  const { data: cards } = trpc.card.listAssignedToMe.useQuery({ organizationId }, { initialData: initialCards });

  const [blockedOnly, setBlockedOnly] = useState(false);
  const [boardFilter, setBoardFilter] = useState("");
  const [role, setRole] = useState<Role>("");
  const [sortKey, setSortKey] = useState<SortKey>("dueDate");
  // Recently completed starts folded away; open sections start open.
  const [collapsed, setCollapsed] = useState<Set<MyWorkSectionId>>(new Set(["completed"]));

  const boards = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of cards) map.set(c.board.id, c.board.name);
    return [...map.entries()];
  }, [cards]);

  const sections = useMemo(() => {
    const now = new Date();
    const result = cards.filter(
      (c) =>
        (!blockedOnly || c.isBlocked) &&
        (!boardFilter || c.board.id === boardFilter) &&
        (!role || (role === "owner" ? c.isOwner : c.isAssignee && !c.isOwner)),
    );
    const sorted = [...result].sort((a, b) => {
      if (sortKey === "priority") return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (sortKey === "board") return a.board.name.localeCompare(b.board.name);
      const aTime = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
      const bTime = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
      return aTime - bTime;
    });
    const bySection = new Map<MyWorkSectionId, MyWorkCard[]>();
    for (const card of sorted) {
      const id = myWorkSection(
        {
          dueDate: card.dueDate,
          isBlocked: card.isBlocked,
          closed: card.column.isDoneColumn,
          cancelled: card.column.category === "CANCELLED",
          awaitingMySignoff: card.awaitingMySignoff,
          completedAt: card.completedAt,
        },
        now,
      );
      if (!id) continue;
      bySection.set(id, [...(bySection.get(id) ?? []), card]);
    }
    if (sortKey === "dueDate") {
      // Most recent first reads better for finished work.
      bySection.get("completed")?.sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());
    }
    return MY_WORK_SECTIONS.map((s) => ({ ...s, cards: bySection.get(s.id) ?? [] })).filter((s) => s.cards.length > 0);
  }, [cards, blockedOnly, boardFilter, role, sortKey]);

  function openCard(card: MyWorkCard) {
    router.push(`/w/${orgSlug}/boards/${card.board.id}?card=${card.id}`);
  }

  function toggle(id: MyWorkSectionId) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (cards.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line py-16 text-center">
        <p className="text-sm text-ink-muted">Nothing assigned to you right now.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 shrink-0 text-ink-muted" />

        {boards.length > 1 && (
          <Select
            value={boardFilter}
            onChange={(e) => setBoardFilter(e.target.value)}
            className="w-auto"
            aria-label="Filter by board"
          >
            <option value="">All boards</option>
            {boards.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}

        <Select
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          className="w-auto"
          aria-label="My role on the task"
        >
          <option value="">Everything for me</option>
          <option value="owner">I own</option>
          <option value="collaborator">I collaborate on</option>
        </Select>

        <label className="flex items-center gap-1.5 text-sm text-ink">
          <Checkbox checked={blockedOnly} onChange={(e) => setBlockedOnly(e.target.checked)} />
          Blocked only
        </label>

        <div className="ml-auto flex items-center gap-1.5">
          <ArrowUpDown className="h-4 w-4 text-ink-muted" />
          <Select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="w-auto"
            aria-label="Sort"
          >
            <option value="dueDate">Sort: Due date</option>
            <option value="priority">Sort: Priority</option>
            <option value="board">Sort: Board</option>
          </Select>
        </div>
      </div>

      {sections.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line py-16 text-center">
          <p className="text-sm text-ink-muted">No work matches these filters.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {sections.map((section) => {
            const isCollapsed = collapsed.has(section.id);
            const headingId = `my-work-${section.id}`;
            return (
              <section key={section.id} aria-labelledby={headingId}>
                <h2 id={headingId}>
                  <button
                    type="button"
                    onClick={() => toggle(section.id)}
                    aria-expanded={!isCollapsed}
                    className="mb-2 flex w-full items-center gap-1.5 border-b border-line pb-1.5 text-left"
                  >
                    <ChevronDown
                      className={cn("h-3.5 w-3.5 text-ink-muted transition-transform", isCollapsed && "-rotate-90")}
                    />
                    <span
                      className={cn(
                        "text-xs font-semibold tracking-wide uppercase",
                        section.id === "overdue" || section.id === "signoff" ? "text-danger" : "text-ink-muted",
                      )}
                    >
                      {section.label}
                    </span>
                    <span className="text-xs text-ink-muted">{section.cards.length}</span>
                  </button>
                </h2>
                {!isCollapsed && (
                  <div className="space-y-2">
                    {section.cards.map((card) => (
                      <MyWorkRow key={card.id} card={card} onOpen={() => openCard(card)} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MyWorkRow({ card, onOpen }: { card: MyWorkCard; onOpen: () => void }) {
  const overdue = isCardOverdue(card.dueDate, card.column.isDoneColumn);
  const priority = PRIORITY_META[card.priority];
  const done = card.column.isDoneColumn;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full flex-col gap-2 rounded-md border border-line bg-surface p-3 text-left shadow-sm transition-shadow hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {card.cardType && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: card.cardType.color }} />
          )}
          <span className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">
            {card.key}
          </span>
          <span className={cn("truncate text-sm font-medium", done ? "text-ink-muted line-through" : "text-ink")}>
            {card.title}
          </span>
          {card.isOwner && (
            <span className="shrink-0 rounded bg-[#D98324]/12 px-1.5 py-0.5 text-[11px] font-medium text-[#A35F12] dark:bg-[#F0A848]/20 dark:text-[#F0A848]">
              Owner
            </span>
          )}
          {card.awaitingMySignoff && (
            <span className="flex shrink-0 items-center gap-1 rounded bg-violet/10 px-1.5 py-0.5 text-[11px] font-medium text-violet">
              <Hourglass className="h-3 w-3" />
              Your sign-off
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1">
            <Kanban className="h-3 w-3" />
            {card.board.name}
          </span>
          <span>{card.column.name}</span>
          {card.cardType && <span>{card.cardType.name}</span>}
          {card.workstream && (
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: card.workstream.color }} />
              {card.workstream.name}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
        <span className="flex items-center gap-1 font-medium" style={{ color: priority.text }}>
          {priority.label}
        </span>
        {card.dueDate && (
          <span className={overdue ? "flex items-center gap-1 font-medium text-danger" : "flex items-center gap-1 text-ink-muted"}>
            <Calendar className="h-3 w-3" />
            {formatDay(card.dueDate)}
            {overdue && " (overdue)"}
          </span>
        )}
        {card.isBlocked && !done && (
          <span className="flex items-center gap-1 rounded bg-[#C1440E]/10 px-1.5 py-0.5 text-danger dark:bg-[#E8703A]/22">
            <Ban className="h-3 w-3" />
            Blocked
          </span>
        )}
      </div>
    </button>
  );
}
