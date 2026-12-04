"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Flag, ListChecks, MessageSquare, Ban, Layers, Calendar, BadgeCheck, Hourglass } from "lucide-react";
import { cn } from "@/lib/utils";
import { isCardOverdue } from "@/lib/dates";
import { assigneeId, assigneeName, assigneeInitial } from "./assignees";
import type { BoardCard } from "./types";
import { PRIORITY_META } from "./types";

const DATE_FORMAT: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
const MAX_VISIBLE_ASSIGNEES = 3;

function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <span className="block h-[3px] w-10 overflow-hidden rounded-full bg-line">
      <span
        className="block h-full rounded-full bg-accent"
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

export function CardPreview({
  card,
  isDoneColumn,
  onOpen,
}: {
  card: BoardCard;
  /// Whether the column this card is currently rendered in is a "done"
  /// column — needed so a past due date on finished work doesn't read
  /// as overdue (same rule My Work already applies).
  isDoneColumn: boolean;
  onOpen: (cardId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });

  const checklistTotal = card.checklistItems.length;
  const checklistDone = card.checklistItems.filter((i) => i.isDone).length;
  const childrenTotal = card.children.length;
  const childrenDone = card.children.filter((c) => c.column.isDoneColumn).length;
  const priority = PRIORITY_META[card.priority];
  const overdue = isCardOverdue(card.dueDate, isDoneColumn);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(card.id)}
      className={cn(
        "cursor-pointer rounded-md border border-line bg-surface p-2.5 text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        isDragging && "opacity-40",
      )}
    >
      {card.cardType && (
        <div className="mb-1 flex items-center gap-1">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: card.cardType.color }}
          />
          <span className="font-[family-name:var(--font-plex-mono)] text-[11px] tracking-wide text-ink-muted uppercase">
            {card.cardType.name}
          </span>
        </div>
      )}

      <p className="text-[13px] leading-snug font-medium text-ink">
        {card.title}
      </p>

      {card.labels.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {card.labels.map(({ label }) => (
            <span
              key={label.id}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-white"
              style={{ backgroundColor: label.color }}
            >
              {label.name}
            </span>
          ))}
        </div>
      )}

      {card.isBlocked && (
        <div className="mt-1.5 flex items-center gap-1 rounded bg-[#C1440E]/10 px-1.5 py-1 dark:bg-[#E8703A]/22">
          <Ban className="h-3 w-3 shrink-0 text-danger" />
          <span className="truncate text-[11px] leading-tight text-danger">
            {card.blockedByCard ? `Blocked by "${card.blockedByCard.title}"` : card.blockedReason || "Blocked"}
          </span>
        </div>
      )}

      {card.approverId && (
        <div
          className={cn(
            "mt-1.5 flex items-center gap-1 text-[11px] font-medium",
            card.approvedAt ? "text-success" : "text-violet",
          )}
        >
          {card.approvedAt ? <BadgeCheck className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}
          {card.approvedAt ? "Signed off" : "Awaiting sign-off"}
        </div>
      )}

      <div className="mt-2 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[11px] text-ink-muted">
          <span
            className="flex items-center gap-1 font-medium"
            style={{ color: priority.color }}
          >
            <Flag className="h-3 w-3" />
            {priority.label}
          </span>
          {card.dueDate && (
            <span
              className={cn(
                "flex items-center gap-1",
                overdue && "font-medium text-danger",
              )}
            >
              <Calendar className="h-3 w-3" />
              {new Date(card.dueDate).toLocaleDateString(undefined, DATE_FORMAT)}
            </span>
          )}
          {checklistTotal > 0 && (
            <span className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1">
                <ListChecks className="h-3 w-3" />
                {checklistDone}/{checklistTotal}
              </span>
              <ProgressBar done={checklistDone} total={checklistTotal} />
            </span>
          )}
          {childrenTotal > 0 && (
            <span className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1">
                <Layers className="h-3 w-3" />
                {childrenDone}/{childrenTotal}
              </span>
              <ProgressBar done={childrenDone} total={childrenTotal} />
            </span>
          )}
          {card._count.comments > 0 && (
            <span className="flex items-center gap-1">
              <MessageSquare className="h-3 w-3" />
              {card._count.comments}
            </span>
          )}
        </div>

        {card.assignees.length > 0 && (
          <div className="flex shrink-0 items-center">
            {card.assignees.slice(0, MAX_VISIBLE_ASSIGNEES).map((a, i) => (
              <span
                key={assigneeId(a)}
                title={assigneeName(a)}
                style={{ marginLeft: i === 0 ? 0 : "-6px", zIndex: MAX_VISIBLE_ASSIGNEES - i }}
                className={cn(
                  "relative flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium ring-2 ring-surface",
                  a.user
                    ? "bg-accent text-white dark:text-[#0B1F2E]"
                    : "border border-dashed border-ink-muted bg-surface text-ink-muted",
                )}
              >
                {assigneeInitial(a)}
              </span>
            ))}
            {card.assignees.length > MAX_VISIBLE_ASSIGNEES && (
              <span
                title={card.assignees
                  .slice(MAX_VISIBLE_ASSIGNEES)
                  .map((a) => assigneeName(a))
                  .join(", ")}
                style={{ marginLeft: "-6px" }}
                className="relative flex h-5 w-5 items-center justify-center rounded-full bg-line text-[11px] font-medium text-ink-muted ring-2 ring-surface"
              >
                +{card.assignees.length - MAX_VISIBLE_ASSIGNEES}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
