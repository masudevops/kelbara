import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sendEmailBatch } from "@/lib/resend";
import { buildDueDigests, type DueReminderRow } from "@/lib/due-digest";

/// Daily due-date reminders (Epic 15), scheduled in vercel.json. Vercel
/// Cron calls this with `Authorization: Bearer $CRON_SECRET`; anything
/// else gets a 401, and so does every request if CRON_SECRET isn't set
/// (fail closed — never run unauthenticated).
///
/// There's no logged-in user here, so this is the one route that doesn't
/// go through withRlsContext: app.create_due_reminders() is a narrow
/// SECURITY DEFINER function (prisma/rls/011_due_reminders.sql) that
/// writes the in-app notifications and returns exactly the rows the
/// digest emails need.
export const maxDuration = 60;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await prisma.$queryRaw<DueReminderRow[]>`select * from app.create_due_reminders()`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const digests = buildDueDigests(rows, appUrl);
  const { sent, failed } = await sendEmailBatch(digests);

  // Overdue automations (Epic 17) ride the same daily run — same trust
  // model, see prisma/rls/012_automation_runs.sql.
  const automationRuns = await prisma.$queryRaw<unknown[]>`select * from app.run_overdue_automations()`;

  // Counts only — no emails or card titles in logs/responses.
  console.log(
    `[cron] due-reminders: ${rows.length} notifications, ${sent} emails sent, ${failed} failed, ${automationRuns.length} overdue automations applied`,
  );
  return Response.json({
    notifications: rows.length,
    emailsSent: sent,
    emailsFailed: failed,
    automationsApplied: automationRuns.length,
  });
}
