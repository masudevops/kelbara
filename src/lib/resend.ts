import { after } from "next/server";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

/// Escapes user-controlled text (card titles, names, comment bodies)
/// before it's interpolated into email HTML, so nobody can inject
/// markup or links into emails sent to their teammates.
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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
