# Epic 13: Optimistic UI

**Status:** In review — built, unit-tested; live two-session verification pending
**Schema change:** No
**Risk:** Low — client-only; the server stays the source of truth via a
refetch on every settle

## Why

From the 2026-12-03 audit: every card edit except drag-and-drop waited a
full server round trip (mutation → invalidate → refetch) before the UI
changed — priority/type/date selects visibly snapped back to the old
value for a beat, checklist ticks lagged, a new card or comment appeared
only after the refetch. On a Kanban tool that reads as sluggish.

Drag-and-drop was already optimistic, but had two bugs:
- On error it rolled back to `initialColumns` (the server render), which
  also undid every other change made since the page loaded.
- Each move's success triggered a full board refresh; with two quick
  moves (or the realtime echo of the first), that refresh landed while
  the second move was still in flight and snapped the card back, then
  forward again.

## Scope

- `src/lib/optimistic.ts`: pure helpers (`applyCardPatch`,
  `applyBlockedPatch`, checklist/temp-row helpers) so the "what should the
  UI show" logic is unit-testable without a browser or DB.
- `Board.tsx`:
  - Move rollback restores the snapshot taken just before that drag.
  - "+ Add card" inserts a placeholder card immediately (same position
    and blocked state `card.create` will give it); removed on error.
  - A pending-mutation counter: refreshes (realtime or post-mutation)
    are skipped while any board mutation is in flight, and the last one
    to settle runs a single reconciling refresh.
  - Placeholder cards can't be dragged or opened until they're real.
- `CardDetailPanel.tsx`: `card.update`, `card.toggleBlocked`, checklist
  create/toggle/delete, and comment create/edit/delete write into the
  React Query cache in `onMutate`, roll back in `onError`, and refetch in
  `onSettled`. Labels/assignees already had synchronous drafts (Epic 8.1);
  they now reset to server state on error instead of staying wrong.
- Pending (temp) comments and checklist items render faded with their
  edit/delete controls disabled.

## Non-goals

- No error toast system — a failed optimistic change rolls back silently,
  the same as drag-and-drop always has. Worth adding separately if
  rollbacks turn out to be noticeable in practice.
- Settings screens (columns, card types, custom field definitions,
  members, contacts, automations) stay refetch-based: low-frequency
  admin actions where a round trip is fine.
- Custom field values (`CustomFieldsSection`) stay refetch-based: formula
  and rollup values are computed server-side, so an optimistic write
  would show stale computed fields anyway.

## Stories

### 13.1 — Pure helpers + unit tests
- [x] `src/lib/optimistic.ts`
- [x] `tests/unit/optimistic.test.ts` (13 tests), runnable without a DB
      via `npm run test:unit`; added to CI

### 13.2 — Board: rollback, optimistic create, refresh guard
- [x] Snapshot rollback for moves
- [x] Placeholder card on create
- [x] Pending-mutation refresh guard

### 13.3 — Card detail panel
- [x] Optimistic field edits, blocked toggle, checklist, comments
- [x] Label/assignee drafts reset on error

## Acceptance criteria

- [x] `lint` / `tsc` / `build` / `test:unit` clean
- [ ] Full `npm test` (DB-backed) still green — no server code changed,
      but run before merge
- [ ] Live, two sessions on one board: rapid consecutive drags never
      snap back; a card added in one session shows up in the other; a
      priority/date/checklist change in the panel updates instantly
- [ ] Live, forced failure (e.g. post 31 comments to hit the rate
      limit): the rejected comment disappears rather than lingering
