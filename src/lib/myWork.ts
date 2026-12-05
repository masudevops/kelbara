/// My Work sections (roadmap 2.7). Pure, so it's unit-tested in
/// tests/unit/my-work.test.ts. Every task lands in exactly one section, in
/// this order of precedence, so nothing assigned to you is ever hidden.
import { calendarDay, localDay } from "./dates";

export const MY_WORK_SECTIONS = [
  { id: "signoff", label: "Awaiting my sign-off" },
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Due today" },
  { id: "blocked", label: "Blocked" },
  { id: "upcoming", label: "Upcoming (next 7 days)" },
  { id: "later", label: "Later or no due date" },
  { id: "completed", label: "Recently completed" },
] as const;
export type MyWorkSectionId = (typeof MY_WORK_SECTIONS)[number]["id"];

/// How far back "Recently completed" looks.
export const RECENT_DAYS = 7;

export type SectionableCard = {
  dueDate: Date | null;
  isBlocked: boolean;
  /// Sitting in a closed (completed or cancelled) column.
  closed: boolean;
  cancelled: boolean;
  awaitingMySignoff: boolean;
  /// When it reached its closed column (null if unknown or open).
  completedAt: Date | null;
};

/// The section a task belongs in, or null when it's closed and not recently
/// completed (cancelled work, or completed over RECENT_DAYS ago).
export function myWorkSection(card: SectionableCard, now = new Date()): MyWorkSectionId | null {
  if (card.closed) {
    if (card.cancelled || !card.completedAt) return null;
    return now.getTime() - new Date(card.completedAt).getTime() <= RECENT_DAYS * 86_400_000 ? "completed" : null;
  }
  if (card.awaitingMySignoff) return "signoff";
  const due = card.dueDate ? calendarDay(card.dueDate) : null;
  const today = localDay(now);
  if (due && due < today) return "overdue";
  if (due === today) return "today";
  if (card.isBlocked) return "blocked";
  if (due && due <= localDay(now, 7)) return "upcoming";
  return "later";
}
