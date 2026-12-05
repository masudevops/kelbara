/// Due and start dates are calendar days: the date pickers store the chosen
/// day as midnight UTC. So a date's day is its UTC calendar date, compared
/// with the viewer's own local "today" (comparing instants would make a
/// task due today read as overdue all day west of UTC).
export function calendarDay(date: Date): string {
  return new Date(date).toISOString().slice(0, 10);
}

/// A stored calendar day as a local-midnight Date, for local day maths
/// (calendar cells, timeline offsets).
export function dayAsLocalDate(date: Date): Date {
  const d = new Date(date);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/// Formats a stored calendar day without shifting it to the viewer's zone.
export function formatDay(date: Date, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(date).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });
}

/// The viewer's local date as YYYY-MM-DD, `days` from `now`.
export function localDay(now = new Date(), days = 0): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/// A card reads as overdue only while its work is still open — once it's
/// sitting in a done column, a due date in the past is just history, not
/// something to flag red. Overdue = the due day is before today, so a task
/// due today isn't overdue until tomorrow. Shared by every place that shows
/// a due date (board card, My Work, backlog).
export function isCardOverdue(dueDate: Date | null, isDoneColumn: boolean, now = new Date()): boolean {
  if (!dueDate || isDoneColumn) return false;
  return calendarDay(dueDate) < localDay(now);
}
