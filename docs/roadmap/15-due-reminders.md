# Epic 15: Due-date reminders

**Status:** In review — built and unit-tested; DB tests written, not yet
run; needs migration + RLS file applied and `CRON_SECRET` set in Vercel
**Schema change:** Additive (2 enum values on `NotificationType`)
**Risk:** Medium — the first code path that reads across tenants (by
design, through one narrow SECURITY DEFINER function)

## Why

Long listed under Phase 2 and ranked first in the 2026-12-03 audit:
assignment and comment notifications exist, but nothing tells anyone a
card is about to be (or already is) late. That needs a scheduled job,
which the event-driven notification system didn't have.

## How it works

1. **Vercel Cron** (`vercel.json`) calls `GET /api/cron/due-reminders`
   daily at 13:00 UTC (8am US Eastern; Hobby plan = once a day, ±1h).
2. The route rejects anything without `Authorization: Bearer $CRON_SECRET`
   — and everything if `CRON_SECRET` is unset (fail closed).
3. It calls **`app.create_due_reminders()`** (`prisma/rls/011_due_reminders.sql`).
   A cron run has no logged-in user, so `withRlsContext` can't scope it;
   instead of a service-role key, this function (decision: option (a),
   2026-12-03):
   - finds cards due today/tomorrow or overdue, not archived, not in a
     done column, for assignees who are registered users with an ACTIVE
     membership in that card's workspace (contacts, suspended members
     skipped);
   - de-dupes against `notifications`: DUE_SOON effectively once per card
     per assignee, OVERDUE at most weekly while it stays overdue;
   - inserts the in-app notifications and returns the same rows.
   It takes no input, is executable by `app_user` only (not the browser's
   `authenticated` role), and re-running it is a no-op.
4. The route builds **one digest email per user** (grouped by workspace,
   overdue first, deep links to each card; `src/lib/due-digest.ts`) and
   sends them with Resend's batch API (`sendEmailBatch`), staying under
   Resend's 2 requests/second limit. Logs and response are counts only.

## Known limits

- "Today" is the UTC calendar day — there's no user/workspace timezone
  setting yet. Due dates are stored as UTC midnight of the picked day, so
  this matches what the date picker shows for most users; someone far
  from UTC may get a reminder a few hours "early" or "late".
- Real email delivery needs a verified Resend domain (same as every
  other notification). In-app notifications work regardless.
- No per-user opt-out yet.

## Stories

### 15.1 — Schema + SQL function
- [x] Migration `20261203180000_add_due_reminder_notification_types`
- [x] `prisma/rls/011_due_reminders.sql`, added to `apply.ts`

### 15.2 — Cron route, digest email, schedule
- [x] `src/app/api/cron/due-reminders/route.ts`, `vercel.json`
- [x] `src/lib/due-digest.ts`; `escapeHtml`/`emailShell` moved to
      `src/lib/email-template.ts` so it's unit-testable
- [x] `sendEmailBatch` in `src/lib/resend.ts`
- [x] `CRON_SECRET` documented in `.env.example`

### 15.3 — Tests
- [x] `tests/unit/due-digest.test.ts` (6 tests)
- [x] `tests/due-reminders.test.ts` (DB): due tomorrow → one DUE_SOON,
      no duplicate on re-run; overdue → OVERDUE; skips later/done/
      contact-only/suspended; `authenticated` role can't execute it.
      Every call runs as `app_user` inside BEGIN … ROLLBACK, so a run
      against a real database leaves nothing behind.
- [x] Local smoke test: 401 with no secret configured, 401 with a wrong
      token, a correct token reaches the DB call

## Rollout (needs the owner — not automated)

1. Apply the migration (`npx prisma migrate deploy` against production)
   and the RLS file (`npm run db:rls`, or run `011_due_reminders.sql` in
   the Supabase SQL editor). **Before merging** — the cron route fails
   until the function exists.
2. Set `CRON_SECRET` in Vercel → Settings → Environment Variables
   (Production).
3. Merge. Crons only run on production deployments.
4. Check it: Vercel → Settings → Cron Jobs → "Run" once; the response
   shows counts. Vercel → Logs filtered to `/api/cron/due-reminders`.

## Acceptance criteria

- [x] `lint` / `tsc` / `build` / `test:unit` clean
- [ ] `npm test` green, including `tests/due-reminders.test.ts`
- [ ] After rollout: a manual cron run creates a "Due soon" notification
      in the bell for a card due tomorrow, and a second manual run the
      same day creates nothing new
