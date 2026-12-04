/// Pure helpers for the workspace dashboard (roadmap 1.2). No I/O, so
/// they're unit-tested in tests/unit/dashboard-metrics.test.ts.
///
/// Due dates are calendar dates: the date picker stores "YYYY-MM-DD" as
/// UTC midnight, so a due date's day is its UTC date part. "Today" is
/// the viewer's own calendar date (browser time zone; there's no
/// per-user or per-workspace time zone setting yet), sent to the server
/// as "YYYY-MM-DD" so the DB compares calendar date to calendar date.

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/// The calendar date of `now` in `timeZone`, as "YYYY-MM-DD".
export function calendarDateIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/// The browser's IANA time zone, or UTC if the runtime can't say.
export function viewerTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/// UTC midnight of a "YYYY-MM-DD" date (how due dates are stored).
export function dayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function addDays(isoDate: string, days: number): string {
  return new Date(dayStart(isoDate).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/// Every real time zone is within UTC-12…UTC+14, so a viewer's "today"
/// is always within one day of the server's UTC date. Anything else is
/// a malformed or stale request.
export function isPlausibleToday(today: string, now: Date = new Date()): boolean {
  if (!ISO_DATE.test(today) || Number.isNaN(dayStart(today).getTime())) return false;
  const utcToday = now.toISOString().slice(0, 10);
  return Math.abs(dayStart(today).getTime() - dayStart(utcToday).getTime()) <= DAY_MS;
}

/// Whole calendar days from `today` to the due date (negative = overdue).
export function daysUntil(dueDate: Date, today: string): number {
  const due = dayStart(dueDate.toISOString().slice(0, 10));
  return Math.round((due.getTime() - dayStart(today).getTime()) / DAY_MS);
}

export function dueLabel(dueDate: Date, today: string): string {
  const days = daysUntil(dueDate, today);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days > 1) return `Due in ${days} days`;
  if (days === -1) return "1 day overdue";
  return `${-days} days overdue`;
}

export type BoardCounts = {
  total: number;
  open: number;
  completed: number;
  /// Closed without being done (workflow category CANCELLED, roadmap 2.3).
  cancelled: number;
  /// Open tasks by workflow category; open tasks in uncategorised columns
  /// are in none of these.
  notStarted: number;
  inProgress: number;
  inReview: number;
  blocked: number;
  overdue: number;
};

export type BoardProgress =
  | { kind: "empty" } // no tasks: a percentage would be meaningless
  | { kind: "no-done-column" } // nothing can count as completed
  | { kind: "percent"; percent: number; allDone: boolean };

/// Task completion for a board: share of its (non-archived) tasks that are
/// completed, leaving cancelled tasks out of both sides. This is task
/// completion only, not project completion: a board whose tasks are all
/// done may still have work nobody has written down yet.
export function boardProgress(
  counts: Pick<BoardCounts, "total" | "completed"> & Partial<Pick<BoardCounts, "cancelled">>,
  hasDoneColumn: boolean,
): BoardProgress {
  const relevant = counts.total - (counts.cancelled ?? 0);
  if (relevant <= 0) return { kind: "empty" };
  if (!hasDoneColumn) return { kind: "no-done-column" };
  const percent = Math.floor((counts.completed / relevant) * 100);
  return { kind: "percent", percent, allDone: counts.completed === relevant };
}

export function sumCounts(boards: BoardCounts[]): BoardCounts {
  return boards.reduce(
    (sum, b) => ({
      total: sum.total + b.total,
      open: sum.open + b.open,
      completed: sum.completed + b.completed,
      cancelled: sum.cancelled + b.cancelled,
      notStarted: sum.notStarted + b.notStarted,
      inProgress: sum.inProgress + b.inProgress,
      inReview: sum.inReview + b.inReview,
      blocked: sum.blocked + b.blocked,
      overdue: sum.overdue + b.overdue,
    }),
    { total: 0, open: 0, completed: 0, cancelled: 0, notStarted: 0, inProgress: 0, inReview: 0, blocked: 0, overdue: 0 },
  );
}
