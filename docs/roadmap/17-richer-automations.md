# Epic 17: Richer automations

**Status:** In review — built; DB tests written, not yet run; needs the
migration and `012_automation_runs.sql` applied
**Schema change:** Additive — `AutomationTrigger` enum, 3 `AutomationAction`
values, nullable `trigger_column_id`, 3 action-target FKs, new
`automation_runs` table (+ RLS policy)
**Risk:** Medium — automations now write to cards, and one new
cross-tenant SQL function (same trust model as Epic 15)

## Why

The original automation was the MVP the feature was requested for: "when
a card enters column X, notify its assignee". monday.com-style
automations are where Kelbara is thinnest against competitors, and the
engine already existed.

## Scope

**Triggers**
- `COLUMN_ENTERED` — a card is moved into a column (the original).
- `CARD_ASSIGNED` — a card gets a new (registered-user) assignee.
- `CARD_OVERDUE` — evaluated by the daily cron (Epic 15's route).

**Actions**
- `NOTIFY_ASSIGNEE` (original), `MOVE_TO_COLUMN`, `ADD_LABEL`, `ASSIGN_USER`.

**Rules**
- One trigger, one action. No conditions.
- **No chaining:** an automation's actions call services directly, never
  back through the automation runner, so a "move to Done" can't fire
  Done's own automations and two rules can't ping-pong.
- Moves respect the **sign-off gate** (Epic 16): an unapproved card stays
  put; the user's own action that triggered it still succeeds.
- `CARD_OVERDUE` allows only `ADD_LABEL` / `ASSIGN_USER`: a move needs
  fractional-position maths that belongs in app code, and a notification
  would duplicate Epic 15's overdue reminder. Each overdue automation
  applies once per (automation, card, due date) — `automation_runs`
  records it, so it re-applies only if the due date changes and lapses.
- Targets must be on this board / in this workspace / an active member;
  unused fields are stored as null (`normalizeAutomation`). Every target
  FK cascades — an automation pointing at a deleted column/label/user is
  removed with it.
- Admin-only to create/enable/delete (unchanged).

**Implementation**
- `src/lib/automation-rules.ts`: pure validation/normalisation/
  description, shared by router and UI.
- `src/server/services/automation.service.ts`: `runEventAutomations`,
  called from `card.move` and `card.setAssignees`.
- `prisma/rls/012_automation_runs.sql`: RLS on `automation_runs` +
  `app.run_overdue_automations()` (SECURITY DEFINER, no input,
  `app_user`-only). Writes labels/assignees, an in-app notification for a
  newly assigned user, and audit-log rows (actor null, metadata names
  the automation). Called by `/api/cron/due-reminders`.
- Settings UI: trigger → (column) → action → (target) builder.

## Non-goals

- Conditions ("only if priority is High"), multiple actions per rule,
  chaining.
- Moves for overdue cards (see above).
- Automations firing on card creation.

## Acceptance criteria

- [x] `lint` / `tsc` / `build` / `test:unit` clean (8 new unit tests)
- [ ] `npm test`: `tests/automations.test.ts` (7 tests — label on enter,
      move without chaining, gate respected, assign on assign, validation,
      overdue function once per due date, `automation_runs` isolation)
- [ ] Live: create one of each trigger/action on the preview

## Rollout

Apply migration `20261203220000_automation_triggers_and_actions`, then
`012_automation_runs.sql` (`npm run db:rls`), before merging. Existing
automations keep working unchanged (`trigger_type` defaults to
`COLUMN_ENTERED`).
