# Epic 16: Sign-off workflow

**Status:** In review — built; DB tests written, not yet run; needs the
migration applied
**Schema change:** Additive — 3 `AuditAction` + 2 `NotificationType`
values, an FK + index on the existing `cards.approver_id`
**Risk:** Medium — adds a server-side rule to card moves/creates

## Why

The Construction template's differentiator against Trello-style tools:
inspection/sign-off before work counts as complete. The schema already
anticipated it (`Card.approverId`/`approvedAt`, `Column.requiresApproval`,
all unused until now). This is a narrow, construction-shaped form of the
"workflow-transition rules" the roadmap excluded in general.

## Rules

- An **admin** marks a column "Requires sign-off" (board settings →
  columns). Admin-only on the server: a member who could switch the gate
  off could skip it.
- An **admin** names a card's approver (any ACTIVE workspace member).
  Admin-only, or anyone could name themselves and self-approve. Changing
  the approver resets an existing sign-off.
- Only the **named approver** can sign off or revoke.
- A card can't **move into** or **be created in** a gated column until
  it's signed off. Enforced in `card.service.ts` (`assertCanEnterColumn`),
  so every path — drag-and-drop, "+ Add card", automations (Epic 17) — is
  bound by it. Reordering within the gated column is allowed.
- Revoking doesn't move a card back out; it just can't re-enter.
- Notifications: the approver gets an in-app + email "sign-off requested";
  assignees get an in-app "signed off". Audit log records approver
  changes, sign-offs and revocations.

## UI

- Column settings: "Requires sign-off" checkbox (disabled for members).
- Board: column header "sign-off" badge; no "+ Add card" in gated columns;
  a refused drop shows a short notice instead of silently snapping back.
- Card preview: "Awaiting sign-off" / "Signed off".
- Card panel: Sign-off section — approver picker (admins), status, and a
  Sign off / Revoke button for the approver (optimistic, Epic 13).

## Non-goals

- Workflow templates don't carry `requiresApproval` yet (needs a column on
  `WorkflowTemplateColumn`); set it per board for now.
- One approver per card; no multi-step or quorum approvals.
- No approval expiry when the card is edited after sign-off.

## Acceptance criteria

- [x] `lint` / `tsc` / `build` / `test:unit` clean
- [ ] `npm test`: `tests/signoff.test.ts` (6 tests: admin-only gate and
      approver, member-only approvers, approver-only sign-off, move and
      create blocked, reset on approver change, revoke + reorder)
- [ ] Live: gate a column, drag an unapproved card in (notice shown),
      sign off as the approver, drag again (moves)

## Rollout

Apply migration `20261203200000_add_card_signoff` before merging. No RLS
change (same tables, same policies).
