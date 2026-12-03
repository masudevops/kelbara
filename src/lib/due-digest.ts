import { emailShell, escapeHtml } from "./email-template";

/// One row from app.create_due_reminders() (prisma/rls/011_due_reminders.sql).
export type DueReminderRow = {
  user_id: string;
  email: string;
  full_name: string | null;
  organization_id: string;
  org_slug: string;
  org_name: string;
  card_id: string;
  card_title: string;
  board_id: string;
  due_date: Date;
  kind: "DUE_SOON" | "OVERDUE";
};

const DAY_MS = 24 * 60 * 60 * 1000;

/// Due dates are stored as UTC midnight of the picked day, and the cron
/// evaluates "today" in UTC too — so compare UTC calendar days.
function utcDay(date: Date): number {
  return Math.floor(date.getTime() / DAY_MS);
}

export function dueLabel(due: Date, now: Date): string {
  const diff = utcDay(due) - utcDay(now);
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  if (diff === -1) return "Overdue by 1 day";
  if (diff < 0) return `Overdue by ${-diff} days`;
  return `Due ${due.toISOString().slice(0, 10)}`;
}

function subjectFor(overdue: number, dueSoon: number): string {
  const parts: string[] = [];
  if (overdue > 0) parts.push(`${overdue} overdue`);
  if (dueSoon > 0) parts.push(`${dueSoon} due soon`);
  const total = overdue + dueSoon;
  return `${parts.join(", ")}: ${total === 1 ? "1 card needs" : `${total} cards need`} your attention`;
}

/// Turns the reminder rows into one digest email per user (not one per
/// card), grouped by workspace, overdue first. Pure — the cron route
/// sends whatever this returns.
export function buildDueDigests(
  rows: DueReminderRow[],
  appUrl: string,
  now = new Date(),
): { to: string; subject: string; html: string }[] {
  const byUser = new Map<string, DueReminderRow[]>();
  for (const row of rows) {
    byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);
  }

  return [...byUser.values()].map((userRows) => {
    const byOrg = new Map<string, DueReminderRow[]>();
    for (const row of userRows) {
      byOrg.set(row.organization_id, [...(byOrg.get(row.organization_id) ?? []), row]);
    }

    const sections = [...byOrg.values()].map((orgRows) => {
      const sorted = [...orgRows].sort((a, b) => a.due_date.getTime() - b.due_date.getTime());
      const items = sorted
        .map((row) => {
          const url = `${appUrl}/w/${row.org_slug}/boards/${row.board_id}?card=${row.card_id}`;
          const color = row.kind === "OVERDUE" ? "#C1440E" : "#55707D";
          return `<li style="margin-bottom: 8px;">
            <a href="${url}" style="color: #1D5C8A; font-weight: 600; text-decoration: none;">${escapeHtml(row.card_title)}</a>
            <span style="color: ${color}; font-size: 13px;"> · ${dueLabel(row.due_date, now)}</span>
          </li>`;
        })
        .join("");
      return `<p style="margin: 16px 0 6px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #55707D;">${escapeHtml(orgRows[0].org_name)}</p>
        <ul style="margin: 0; padding-left: 18px;">${items}</ul>`;
    });

    const first = userRows[0];
    const overdue = userRows.filter((r) => r.kind === "OVERDUE").length;
    const greeting = first.full_name ? `Hi ${escapeHtml(first.full_name)},` : "Hi,";
    return {
      to: first.email,
      subject: subjectFor(overdue, userRows.length - overdue),
      html: emailShell(
        `<p>${greeting}</p><p>These cards assigned to you are coming due:</p>${sections.join("")}`,
        `${appUrl}/w/${first.org_slug}/my-work`,
        "Open My Work",
      ),
    };
  });
}
