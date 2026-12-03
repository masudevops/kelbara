import { after } from "next/server";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

async function deliver(params: { to: string; subject: string; html: string }) {
  try {
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? "Kelbara <onboarding@resend.dev>",
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
    if (error) {
      console.error("[email] send failed:", error);
    }
  } catch (err) {
    console.error("[email] send threw:", err);
  }
}

const BATCH_LIMIT = 100; // Resend's max emails per batch request

/// Sends many emails in as few requests as possible (Resend allows 2
/// requests/second, so one-request-per-email breaks past a couple of
/// recipients). Awaited, unlike sendEmail: callers are background jobs
/// (the due-reminders cron) that want an accurate sent/failed count.
/// Never throws — a failed chunk is logged and counted.
export async function sendEmailBatch(
  emails: { to: string; subject: string; html: string }[],
): Promise<{ sent: number; failed: number }> {
  const from = process.env.RESEND_FROM_EMAIL ?? "Kelbara <onboarding@resend.dev>";
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < emails.length; i += BATCH_LIMIT) {
    const chunk = emails.slice(i, i + BATCH_LIMIT);
    try {
      const { error } = await resend.batch.send(chunk.map((e) => ({ from, ...e })));
      if (error) {
        console.error("[email] batch send failed:", error);
        failed += chunk.length;
      } else {
        sent += chunk.length;
      }
    } catch (err) {
      console.error("[email] batch send threw:", err);
      failed += chunk.length;
    }
  }
  return { sent, failed };
}

/// Fire-and-forget email send: logs failures instead of throwing, since
/// no notification email should ever block or fail the mutation that
/// triggered it (assigning a card, posting a comment, ...).
///
/// Scheduled with Next's `after()` so the Resend HTTP call runs once the
/// response is sent, not while withRlsContext is holding a pooled
/// Postgres connection open inside its transaction. Outside a request
/// scope (Vitest calling tRPC directly) `after()` throws, so fall back
/// to an unawaited send.
export async function sendEmail(params: { to: string; subject: string; html: string }) {
  try {
    after(() => deliver(params));
  } catch {
    void deliver(params);
  }
}
