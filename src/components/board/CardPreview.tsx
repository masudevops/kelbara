"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Flag, ListChecks, MessageSquare, Ban, Layers, Calendar, BadgeCheck, Hourglass, Paperclip, Clock, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { isCardOverdue } from "@/lib/dates";
import { assigneeId, assigneeName, assigneeInitial, ownerFirst } from "./assignees";
import type { BoardCard } from "./types";
import { PRIORITY_META, openBlockers } from "./types";
import { CardQuickActions, type QuickAction } from "./CardQuickActions";

export type Density = "comfortable" | "compact";

/// What the quick-action menu needs from the board. Absent (e.g. the
/// drag overlay) = no menu.
export type CardQuickActionsContext = {
  meId: string | null;
  columns: { id: string; name: string; blockedReason?: string }[];
  onAction: (cardId: string, action: QuickAction) => void;
};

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
  density = "comfortable",
  quickActions,
}: {
  card: BoardCard;
  /// Whether the column this card is currently rendered in is a "done"
  /// column — needed so a past due date on finished work doesn't read
  /// as overdue (same rule My Work already applies).
  isDoneColumn: boolean;
  onOpen: (cardId: string) => void;
  density?: Density;
  quickActions?: CardQuickActionsContext;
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
  const waitingOn = isDoneColumn ? [] : openBlockers(card);
  const compact = density === "compact";
  const assignedToMe = !!quickActions?.meId && card.assignees.some((a) => a.user?.id === quickActions.meId);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(card.id)}
      className={cn(
        "group relative cursor-pointer rounded-md border border-line bg-surface text-left shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        compact ? "px-2.5 py-1.5" : "p-2.5",
        isDragging && "opacity-40",
      )}
    >
      {(card.cardType || quickActions) && !compact && (
        <div className="mb-1 flex min-h-5 items-center justify-between gap-1">
          {card.cardType ? (
            <span className="flex min-w-0 items-center gap-1">
              {card.key && (
                <span className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">
                  {card.key} ·
                </span>
              )}
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: card.cardType.color }} />
              <span className="truncate font-[family-name:var(--font-plex-mono)] text-[11px] tracking-wide text-ink-muted uppercase">
                {card.cardType.name}
              </span>
            </span>
          ) : (
            <span className="font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">{card.key}</span>
          )}
          {quickActions && (
            <CardQuickActions
              cardTitle={card.title}
              priority={card.priority}
              assignedToMe={assignedToMe}
              canAssignMe={!!quickActions.meId}
              currentColumnId={card.columnId}
              columns={quickActions.columns}
              onAction={(action) => quickActions.onAction(card.id, action)}
            />
          )}
        </div>
      )}

      <div className="flex items-start justify-between gap-1">
        <p className={cn("text-[13px] leading-snug font-medium text-ink", compact && "line-clamp-2")}>
          {compact && card.key && (
            <span className="mr-1 font-[family-name:var(--font-plex-mono)] text-[11px] font-normal text-ink-muted">
              {card.key}
            </span>
          )}
          {card.title}
        </p>
        {compact && quickActions && (
          <CardQuickActions
            cardTitle={card.title}
            priority={card.priority}
            assignedToMe={assignedToMe}
            canAssignMe={!!quickActions.meId}
            currentColumnId={card.columnId}
            columns={quickActions.columns}
            onAction={(action) => quickActions.onAction(card.id, action)}
          />
        )}
      </div>

      {!compact && (card.labels.length > 0 || card.workstream) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {card.workstream && (
            <span
              className="flex max-w-full items-center gap-1 rounded border border-line px-1.5 py-0.5 text-[11px] font-medium text-ink"
              title={`Workstream: ${card.workstream.name}`}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: card.workstream.color }} />
              <span className="truncate">{card.workstream.name}</span>
            </span>
          )}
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

      {/* Roadmap 2.5: open tasks this one waits on. */}
      {waitingOn.length > 0 && (
        <div
          className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-[#A35F12] dark:text-[#F0A848]"
          title={`Waiting on ${waitingOn.map((b) => `${b.key} ${b.title}`).join(", ")}`}
        >
          <Link2 className="h-3 w-3" />
          Waiting on {waitingOn.length === 1 ? waitingOn[0].key : `${waitingOn.length} tasks`}
        </div>
      )}

      {!compact && card.approverId && (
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

      <div className={cn("flex items-center justify-between gap-2", compact ? "mt-1" : "mt-2")}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-muted">
          <span
            className="flex items-center gap-1 font-medium"
            style={{ color: priority.text }}
          >
            <Flag className="h-3 w-3" />
            {priority.label}
          </span>
          {card.dueDate &&
            (overdue ? (
              // Text, not just colour: "Overdue" reads without colour vision.
              <span className="flex items-center gap-1 rounded bg-[#C1440E]/10 px-1 font-medium text-danger dark:bg-[#E8703A]/22">
                <Clock className="h-3 w-3" />
                Overdue · {new Date(card.dueDate).toLocaleDateString(undefined, DATE_FORMAT)}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {new Date(card.dueDate).toLocaleDateString(undefined, DATE_FORMAT)}
              </span>
            ))}
          {checklistTotal > 0 && (
            <span className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1">
                <ListChecks className="h-3 w-3" />
                {checklistDone}/{checklistTotal}
              </span>
              {!compact && <ProgressBar done={checklistDone} total={checklistTotal} />}
            </span>
          )}
          {childrenTotal > 0 && (
            <span className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1">
                <Layers className="h-3 w-3" />
                {childrenDone}/{childrenTotal}
              </span>
              {!compact && <ProgressBar done={childrenDone} total={childrenTotal} />}
            </span>
          )}
          {card._count.attachments > 0 && (
            <span className="flex items-center gap-1" title={`${card._count.attachments} attachment(s)`}>
              <Paperclip className="h-3 w-3" />
              {card._count.attachments}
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
            {ownerFirst(card).slice(0, MAX_VISIBLE_ASSIGNEES).map((a, i) => (
              <span
                key={assigneeId(a)}
                title={card.owner && a.user?.id === card.owner.id ? `Owner: ${assigneeName(a)}` : assigneeName(a)}
                style={{ marginLeft: i === 0 ? 0 : "-6px", zIndex: MAX_VISIBLE_ASSIGNEES - i }}
                className={cn(
                  "relative flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium ring-2 ring-surface",
                  card.owner && a.user?.id === card.owner.id && "ring-[#D98324] dark:ring-[#F0A848]",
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
                title={ownerFirst(card)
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
