# Kelbara — Enhancement Roadmap & Tracker

Source of truth for the "Platform Enhancement & Product Maturity" programme
(brief received 2026-12-03). Builds on — does not replace — `FEATURES.md`
(what's shipped) and `docs/roadmap/` (Epics 1–19, all shipped).

Status keys — **Existing**: ✅ implemented · 🟡 partial · ❌ missing ·
🔧 needs refactor · n/a. **Impl**: ⬜ not started · 🔄 in progress ·
✅ done · ⏸ blocked on approval.

**Phases (revised 2026-12-05):**
- Phase 0: Application audit (completed)
- Phase 1: Core UI & UX (completed)
- Phase 2: Project management foundation (completed)
- Phase 3: Intelligent board templates (current)
- **Phase 4: Enterprise SaaS branding, website & product design** (new; starts once Phase 3 is verified in production)
- Phase 5: Advanced productivity (previously Phase 4; items renumbered 4.x → 5.x)
- Phase 6: Production maturity (previously Phase 5; items renumbered 5.x → 6.x)
- Phase 7: SaaS monetization, subscription management & platform administration (design only; nothing paid until explicitly approved)

---

## Phase 0 — Audit findings (2026-12-03)

### Stack & architecture (verified)

- Next.js 16 App Router, React 19, TS, Tailwind 4 (semantic tokens in
  `src/app/globals.css`: ink / line / canvas / surface / accent …, light +
  `.dark`), IBM Plex Sans/Mono, lucide icons.
- tRPC 11 + React Query 5, zod 4 on every procedure. Server components call
  tRPC via `requireServerCaller()`; client components via `trpc.*`.
- Prisma 6.19 (pinned) on Supabase Postgres. **All tenant tables carry
  `organizationId`; RLS policies are single-table org-membership checks**
  (`prisma/rls/`). Every request runs in `withRlsContext`.
- Supabase Auth, Storage (private bucket, RLS on `storage.objects`),
  Realtime (board refresh). Resend email. Upstash-style Redis rate limiting.
- Tests: Vitest **integration tests against the database in `.env.local`**
  through the real RLS chain; tenant-isolation and membership-auth suites
  exist. 5 pure unit suites in `tests/unit/`.

### Authorization model (important for every phase)

- Two org roles: ADMIN / MEMBER. Admin-only: invites, roles, board archive,
  setting a card approver, column settings that gate sign-off.
- **No board-level membership or access control.** Every active org member
  can read and edit every board/card in the org. "Board members" in a board
  header therefore can only mean "org members" today.
- Any member can **hard-delete** a card (`card.delete` → `db.card.delete`).
  `Card.archivedAt` exists but has no UI path.

### Baseline health

| Check | Result |
|---|---|
| `tsc --noEmit` | ✅ clean |
| `npm run lint` | ✅ 0 errors, 1 pre-existing warning (`<img>` in AttachmentsSection) |
| `npm run test:unit` | ❌ **pre-existing break**: `tests/setup.ts` is a global `setupFiles` entry that throws without `DATABASE_URL`, so even pure unit tests can't run without DB env — **fixed in `chore/local-supabase`** |
| `npm test` (integration) | not run — hits the DB in `.env.local`; needs confirmation it's not production |

### Bugs / debt found during audit

| # | Finding | Severity | Where |
|---|---|---|---|
| A1 | ~~Parent/child cycle check is one level deep — A→B→C→A is accepted~~ **Fixed** in `789280c`: full recursive ancestor walk under a per-board advisory lock; tested in `card-stability.test.ts` (any depth) | Medium (data integrity) | `card.service.ts` `assertValidParent` |
| A2 | Board progress bar paints every non-done column in accent → bar looks 100% full when nothing is done | Medium (misleading UI) | `BoardProgressBar.tsx` |
| A3 | Dashboard board identifier `SHT.01…` is the array index — changes as boards are added | Low | `w/[orgSlug]/page.tsx` |
| A4 | `test:unit` can't run without DB env (see above) | Low (DX) | `vitest.config.mts`, `tests/setup.ts` |
| A5 | Dashboard loads every card of every board to count in JS | Low now / Medium at scale | `dashboard.ts` |
| A6 | Built-in templates are copied into each org at creation — editing `src/server/templates/*.ts` only affects **new orgs**; existing orgs (5Spice) keep old built-in rows | Design constraint | `workflowTemplate.service.ts` |
| A7 | `CARD_UPDATED` audit metadata stores new values only (no `from`), so activity can't render "X → Y" for most fields | Low | `card.service.ts` |
| A8 | Software template description promises "Sprints" — no sprint entity exists | Low (copy) | `it-dev.template.ts` |
| A9 | Card hard delete by any member; no archive UI | Medium (data safety) | `card.ts` router |

### Reusable foundations (don't rebuild)

- **Custom fields per card type** (TEXT/NUMBER/SELECT/FORMULA/ROLLUP) already
  give "optional fields shown only for the relevant task type" — the core of
  3.2–3.4's optional-field requirement. Rollups already sum across children.
- **WorkflowTemplate rows** (org-scoped, columns + card types) already make
  templates data-driven and "initialize, don't restrict"; **Save as
  template** exists (5.6 partial; was 4.6).
- **AuditLog** with per-card index → task activity and org activity feed.
- **Backlog** = sortable/filterable table + CSV export with formula-injection
  guard (`src/lib/csv.ts`) → basis for List view (2.1) and export (2.8).
- **Notifications** (in-app + email), due reminders, automations, mentions.
- `blockedByCardId` (single FK) → seed for dependencies (2.5).

---

## Revised execution order (approved 2026-12-03, rev 2)

The production Supabase project (free tier) holds real 5Spice data. Every
DB-touching step below runs **locally only** until explicitly approved.

| Order | Track | Branch | Scope | DB impact | Status |
|---|---|---|---|---|---|
| 0a | Merge PR #12 | `feat/template-signoff` → `main` | See F1 / F2 | Prod migration first | ✅ released 2026-12-04: verified backup → migration → merge `2099be1` |
| 0b | Local dev/test env | `chore/local-supabase` | See L1, L2 | Local only | ✅ released: PR #13 (`475715f`), #16 (`91a0b5a`) |
| 1 | Stabilization | `fix/core-stability` | S1 cycle fix (any depth), S2 archive/restore + admin-only permanent delete | None; cron SQL functions changed | ✅ released: PR #14 (`10a36af`); SQL functions applied to production 2026-12-04 |
| 2 | PR 1 Dashboard | `feat/phase1-dashboard` | 1.2 | None | ✅ released: PR #15 (`382c7a5`) |
| 3 | PR 2 Board UX | `feat/phase1-board-ux` | 1.4, 1.5, 1.5a, 1.6 | None | ✅ released: PR #17 (`4d4bbce`) |
| 4 | PR 3 Sidebar | `feat/phase1-sidebar` | 1.3, prefs keyed by `userId + orgId` | None | ✅ released: PR #23 (`606a140`) |
| 5 | PR 4 Task panel | `feat/phase1-task-panel` | 1.7 | None | 🔄 PR open (P1) |
| 5b | Board-level authorization | `feat/board-access` | S3/M8: visibility, board roles, RLS, storage, UI | Additive + reviewed backfill | ✅ released: #25, #26 (hotfix), #27 |
| 6 | Migration batch (design → approval → local → prod) | `feat/schema-batch-1` | M1–M8 below | Additive | ⬜ design |

### F1 — PR #12 (`feat/template-signoff`) readiness

- 1 commit ahead of `main`, no conflicts; CI (lint/tsc/unit/build) and Vercel preview green.
- Adds migration `20261204030000_template_column_requires_approval`:
  `ALTER TABLE workflow_template_columns ADD COLUMN requires_approval`
  **plus an `UPDATE` that flips "Complete" to sign-off-required on every
  existing workspace's built-in Construction template (including 5Spice).**
  Boards are untouched, but it is an automatic template modification —
  conflicts with the "don't overwrite 5Spice templates automatically" rule.
- Read-only `prisma migrate diff` against the `DIRECT_URL` in `.env.local`
  shows that DB is missing exactly this column and nothing else (no other
  drift at the Prisma level; RLS/SQL functions not covered by that diff).
- Merge order matters: Vercel deploys `main`, and the merged code writes
  `requires_approval` on board creation → **board creation breaks in prod
  if merged before the migration is applied.**
- Recommendation: drop the `UPDATE` from the migration (schema-only,
  existing templates keep current behaviour; adoption via the template
  upgrade mechanism, T1), re-run CI, apply migration to prod (approval),
  then merge.

### L1 — Local environment (done 2026-12-03, `chore/local-supabase`)

- Supabase CLI `3.5.0` pinned as devDependency (verified working with Docker
  29.5 / Compose 5.1; matches Gymly's 3.x line; local Postgres 17.12 vs
  production 17.6 — same major).
- `supabase/config.jsonc`: `project_id: kelbara`, ports 55320–55329; edge
  runtime, analytics, imgproxy, pooler off. Prisma migrations stay the
  source of truth (Supabase migrations/seed disabled).
- `docker-compose.local.yml`: Redis on 127.0.0.1:56379 (rate-limit tests).
- `scripts/kelbara-db.ts` + `scripts/lib/env-profile.ts`: every DB command
  explicitly loads and validates one profile; local profiles must target
  127.0.0.1:55322 (rejects prod and Gymly's 54322); destructive local ops
  also verify the `supabase_db_kelbara` container owns the port and the
  project is unlinked; prod scripts need `*:prod` + `KELBARA_ALLOW_PROD=1`
  + matching `KELBARA_PROD_PROJECT_REF` + typed confirmation; tests strip
  prod overrides and `tests/setup.ts` re-checks independently.
- **Fixed hazard:** `package.json#prisma.seed` used `.env.local`, so a
  local `prisma migrate reset` would have seeded demo data into production.
- `prisma/rls/apply.ts` (approved change): `RLS_ENV_FILE` required and
  allow-listed, must match the process's `DIRECT_URL`, supports local
  non-pooler usernames; prod behaviour unchanged.
- Synthetic seed (`prisma/seed.ts`): 4 local Auth users, 2 workspaces, all
  4 template types incl. an empty Blank board; uses the app's services.
- Vitest projects `unit` (no env) / `integration` (local only).
- **Validation:** local schema fingerprint vs production (read-only) —
  identical: 210 columns, 26 RLS tables, 36 policies, 7 `app.*` functions,
  9 enums, 83 indexes, realtime publication. Unit 55/55 with no DB env;
  integration 98/98 on local; browser login as seeded admin → dashboard,
  no cross-tenant data, 0 page errors.
- Runbook: `docs/runbooks/local-development.md` (linked from README).

### F2 — PR #12 corrected migration: local validation (2026-12-03)

Branch `fix/template-signoff-schema-only` (from `feat/template-signoff`):
migration is now schema-only (`ADD COLUMN requires_approval BOOLEAN NOT
NULL DEFAULT false`); the backfill test is replaced by a guard test that
fails if the migration ever contains UPDATE/INSERT/DELETE.

| Check (local DB = production schema + synthetic data) | Result |
|---|---|
| PR #12 code **before** migration | ❌ board/template ops fail (`requires_approval does not exist`) — confirms "migrate first, then merge" |
| Apply migration | ✅ only `20261204030000_…` applied |
| Existing template config (32 rows, hash) | ✅ unchanged; 0 templates require approval |
| Existing board columns (26 rows, hash) | ✅ byte-identical |
| Currently deployed code (`main`) vs migrated schema | ✅ 98/98 integration tests |
| PR #12 code vs migrated schema | ✅ 101/101 integration (98 + 3 sign-off template tests), 55/55 unit, tsc, lint, `next build` — on local branch `test/pr12-on-local-env` (PR #12 rebased onto `chore/local-supabase`; pushed PR history unchanged) |
| tsc / lint on PR branch | ✅ / ✅ (1 pre-existing warning) |
| CI + Vercel preview | ✅ green on `a27832b` (PR description updated to schema-only rollout) |

**Backup (free plan has none):** before the prod migration, the owner runs
a schema + data dump to a private location outside the repo, e.g.
`npx supabase db dump --db-url "$DIRECT_URL" -f <private>/kelbara-schema.sql`
and `… --data-only -f <private>/kelbara-data.sql` (loaded from
`.env.local` in the owner's shell; contains customer data — never commit
or copy into the local stack).

**Rollback:** the column is additive with a default, and the deployed code
never reads it. While PR #12's code is *not* deployed:
`ALTER TABLE workflow_template_columns DROP COLUMN requires_approval;` and
delete its `_prisma_migrations` row. After PR #12 is deployed, roll back
the code first (Vercel instant rollback), then the column. No data is lost
either way (no template uses the flag until someone opts in).

**Production sequence (each step needs approval):** push the fix to
`feat/template-signoff` → CI + Vercel preview green → backup → 
`db:migrate:prod` → smoke-test prod board creation (old code, new schema)
→ merge PR #12 → smoke-test board creation (new code).

### S2 — Task edit / archive / restore / delete policy

`cards.archived_at` already exists and every list query already filters
`archivedAt: null`, so persistent archiving needs **no migration**.

| Action | Who (now) | Who (after board access, M8) | Enforcement |
|---|---|---|---|
| Edit | Any active org member | Board EDITOR+ | service + RLS |
| Archive | Any active org member | Board EDITOR+ | service; audit `CARD_UPDATED {archivedAt}` until dedicated enum values (M6) |
| Restore | Any active org member | Board EDITOR+ | service; "Archived" list in board settings |
| Permanent delete | **Org ADMIN only, and only an already-archived card** | Org ADMIN or board MANAGER | `assertAdmin` + `archivedAt` precondition in `card.delete` |

Card detail "Delete" becomes "Archive"; permanent delete lives in the
Archived list. Children of an archived parent stay live (unchanged
SetNull semantics on hard delete).

### S1/S2 — Implementation status (`fix/core-stability`, committed locally)

Branch stack (local only, nothing pushed):
`main` ← `chore/local-supabase` (`58bc54c`) ← `fix/core-stability`
(`789280c` cards, `10089f5` cron SQL, then this roadmap update) ←
`feat/phase1-dashboard` (next).

| Item | Status | Notes |
|---|---|---|
| Parent loop check, any depth | ✅ | Recursive CTE over the proposed parent's ancestors (depth cap 1000) |
| Concurrency | ✅ | Per-board `pg_advisory_xact_lock(hashtextextended('card-parent:'+boardId))`. **Only write path** for `parentCardId` is `updateCard` (the seed uses it too). Parents must be on the same board, checked after the lock; cards can't change board (and `moveCard` now rejects another board's column), so there's no cross-board bypass. Transaction-scoped: released on commit **and** rollback (tested: a failed attempt doesn't hold up the next one). Other boards aren't blocked (tested with a lock held on one board). The concurrency test fails with the lock removed |
| Archive / restore | ✅ | Any member; audited as `CARD_UPDATED {archived}` |
| Archived = read-only | ✅ | `loadWritableCard` is the single gate: card fields, parent, blocking, assignees, labels, approver and sign-off, comments (create, edit, delete incl. admin moderation), checklist (create, toggle, delete), custom field values, attachments (create, delete), and event automations. Cards on deleted boards are refused the same way, and so is creating a card on a deleted board. Reads, restore and admin delete still work. UI: panel sections disabled, title read-only |
| Permanent delete | ✅ | Org ADMIN, archived card, `confirm: true`. Audit row keeps title and board |
| Attachment cleanup | ✅ | Authorization, then DB delete and audit (paths recorded, `storageCleanup: "pending"`), **commit**, then `card.cleanupFiles` removes the files with the admin's session (storage RLS applies). A failed DB delete never touches files. A failed cleanup stays `pending`, is logged, and is listed under board settings → Archived cards with Retry. Cleanup is idempotent. Paths must be `<org>/<card>/<name>` (checked when recorded and again before removal). An upload the server refuses to record is removed by the client. Verified in the browser: real file uploaded → card deleted → 0 storage objects, status `done` |
| Exclusion | ✅ | Board, search, My Work, dashboard counts, sub-tasks, rollups (single-card and board export now agree), due reminders, overdue automations. Cards on deleted boards are excluded from search, My Work, reminders and overdue automations |
| Blocked since | ✅ | First `CARD_BLOCKED` after the latest `CARD_UNBLOCKED`. Column-driven blocks are now logged |
| Board settings → Archived cards | ✅ | Restore (all) / Delete (admins) / pending file cleanups (admins) |

Tests: unit 57/57, integration 121/121 (98 baseline + 23 new); typecheck,
lint (0 errors, 1 old warning) and `next build` pass. Cron SQL tests
were shown to fail against the old function definitions.

**Production deployment needed separately (not applied):**
`prisma/rls/011_due_reminders.sql` and `012_automation_runs.sql` changed
(one `join boards … archived_at is null` each). After `fix/core-stability`
merges, run `KELBARA_ALLOW_PROD=1 KELBARA_PROD_PROJECT_REF=<ref> npm run
db:rls:prod` (re-creates the functions; idempotent; app_user's password
is left alone when the production `DATABASE_URL` works). Needs explicit
approval.

**Known limitations**
- The Storage upload itself is direct from the browser under storage
  RLS (org folder only), so a crafted client can still put a file in its
  org's folder for an archived card. It can't *register* it, and the
  normal client removes refused uploads. Tightening needs a
  storage-policy change (`004_storage.sql`, protected).
- A cleanup that's never retried leaves files until an admin clicks
  Retry. There's no scheduled sweep, by choice: no new background
  infrastructure.
- Archive/restore use `CARD_UPDATED`; dedicated audit actions wait for M6
  (migration).
- Navigation buttons inside the archived panel's disabled sections
  (e.g. "Open parent") are disabled too.
- Blocks applied by column moves before this change have no
  "blocked since" date.

### L2 — Several worktrees on one local stack

- One `app_user` password per clone in `.git/kelbara-local/` (shared by
  all worktrees, mode 600, never tracked). `apply.ts` accepts it only for
  local env files, a local `KELBARA_ENV` and Kelbara local URLs. The
  runner also checks the container owns port 55322. Production is
  untouched, and a negative test confirms refusal with
  `KELBARA_ENV=production`.
- DB-changing commands and integration tests take a session advisory
  lock, so they run one at a time. Verified: two worktrees started
  `test:integration` together; one waited, both passed 121/121, and setup
  in the new worktree didn't break the existing one.
- The schema is shared across worktrees; `db:local:reset` before testing a
  branch with different migrations (runbook).
- `kelbara-wt/template-signoff` (`test/pr12-on-local-env`) predates this
  tooling. Don't run `db:rls`/`setup` there, because its old `apply.ts`
  would rotate the password again. Rebase or discard it after PR #12.

### D1 — PR 1 Dashboard (released, PR #15)

Stacked on `fix/core-stability`. No migrations, no protected files.

| Item | Done | Notes |
|---|---|---|
| Summary: Total / Open / Completed / Blocked / Overdue | ✅ | Open + Completed = Total. Blocked and Overdue are open tasks and overlap (shown explicitly). No "In progress" until 1.2b |
| Board overview | ✅ | Wording is "% of tasks done", never project completion. Boards with no tasks show "No tasks yet"; boards with no Done column say nothing can count as completed. `floor`, so 100% means every task |
| Upcoming deadlines | ✅ | Open tasks due today through +7 days |
| Needs attention | ✅ | Overdue, Blocked (with blocked-since), Unassigned, Awaiting sign-off. Counts are exact, lists show 6 and say "Showing 6 of N. Open each board to see the rest" |
| Recent activity | ✅ | Audit log, excluding archived tasks and deleted boards |
| Navigation | ✅ | Blocked/Overdue tiles jump to their lists on the same page (`#attention-*`); task rows deep-link to the card (`?card=`). No filtered view is implied |
| New task | ✅ | Board + column picker. Boards without columns (e.g. Blank) are listed but disabled, with a note to add a column; nothing is created automatically. Sign-off-gated columns aren't offered. Opens the new card on its board |
| States | ✅ | Skeleton loading, error with Try again, no-boards empty state, empty states per section |
| Exclusions | ✅ | Archived tasks and deleted boards everywhere (SQL and Prisma filters, plus RLS) |
| Aggregation | ✅ | Per-board counts in one SQL `count(*) filter (…) group by board_id`; lists and counts are DB-side. Fixes A5. The old `dashboard.stats` (loaded every card) is replaced by `dashboard.overview` |
| Identifiers | ✅ | `SHT.xx` removed (A3) |
| Column names | ✅ | Only `isDoneColumn` / `isBlocked` / `requiresApproval` flags (tested with columns named "Queue"/"Shipped") |
| Time zone | ✅ | The browser's IANA zone; its calendar date is sent as `today` and compared with `due_date::date` (due dates are calendar dates at UTC midnight). Re-evaluated when the tab regains focus. The server rejects dates more than a day from UTC |

Tests: unit 67/67 (10 new in `dashboard-metrics.test.ts`), integration
129/129 (8 new in `tests/dashboard.test.ts`, incl. tenant isolation,
overlap, exclusions and viewer-date semantics); typecheck, lint and build
pass. Browser: light, dark, phone (390px, no overflow), the New task flow
incl. a Blank board, and a member account; 0 console or page errors.

**Limitations:** there's no org or user time zone setting (it would need a
migration), so the dashboard follows the viewer's device while email
reminders and overdue automations use UTC dates. A task due today can be
"overdue" for a viewer east of UTC before the cron agrees. Data loads
client-side, because "today" depends on the browser, so there's no SSR
for the dashboard body. Activity is the latest 12 entries, not paginated.

### Release log

| Date | PR | Merge | What | Production |
|---|---|---|---|---|
| 2026-12-04 | #13 | `475715f` | Local stack + guarded DB tooling, verified backups, narrow SQL deploys, release policy | ✅ deployed; public pages 200, no client errors |
| 2026-12-04 | #14 | `10a36af` | Core stability (S1/S2) | ✅ deployed; cron SQL functions **not yet** applied |
| 2026-12-04 | #15 | `382c7a5` | Dashboard redesign (D1) | ✅ deployed; public pages 200 |
| 2026-12-04 | #16 | `91a0b5a` | Guarded prod migrate works without `DATABASE_URL` in `.env.local` | ✅ deployed |
| 2026-12-04 | #17 | `4d4bbce` | Board & Kanban UX (B1) | ✅ deployed; public pages 200 |
| 2026-12-04 | #18 | `8806ded` | Production runner: operation-scoped non-interactive mode + enforced safety checks | ✅ tooling |
| 2026-12-04 | #19 | `8cbcbbd` | Backup verification against the dump's snapshot window (live writes) | ✅ tooling |
| 2026-12-04 | #12 | `2099be1` | Template sign-off (schema-only migration) | ✅ deployed after migration; public pages 200 |
| 2026-12-04 | #20 | `7141ebd` | QA account + post-deploy smoke test | ✅ tooling; production QA account blocked (see below) |

**Production database operations, 2026-12-04** (project `hdqmafoguibvifyvrlpe`,
logged in `~/kelbara-backups/prod-operations.log`):

1. Drift check: none; exactly 1 pending migration (`20261204030000_template_column_requires_approval`).
2. Backup `production-2026-12-04T16-16-12-731Z`: verified, restore-tested, 29 tables / 744 rows.
   Two earlier attempts failed verification only because of live writes,
   which led to fix #19. The unverified dumps were deleted.
3. `db:migrate:prod`: applied; post-check found no table losing rows; up to date.
4. `db:sql:prod -- 011 012`: one transaction; both functions identical to the
   tested local versions; data preserved.
5. Read-only verification: `requires_approval boolean NOT NULL DEFAULT false`;
   **0 of 16 template columns gated** (no existing template modified);
   0 of 62 board columns gated (unchanged); both functions skip archived boards.
6. PR #12 merged and deployed. Rollback, if ever needed: Vercel instant
   rollback, then `ALTER TABLE workflow_template_columns DROP COLUMN requires_approval`
   (only while no deployed code reads it; destructive, so owner approval).

**Resolved finding (A-env):** `.env.local` has no `DATABASE_URL`; the
production app uses Vercel's copy. The guarded migrate commands handle it (#16).

| 2026-12-04 | #25 | `69e2833` | Board access expand phase (M8a): verified backup → expand migration → backfill (144 rows, all checks) | ✅ smoke 17/17 |
| 2026-12-04 | #26 | `1aee916` | **Security hotfix**: cross-workspace self-promotion via `membership.updateRole` (critical, pre-existing; never exploited) | ✅ smoke 17/17 |
| 2026-12-04 | #27 | `43a866a` | Board-level authorization (M8b): 4 migrations, 013/011/012/014 SQL (all 8 functions identical to local), app + UI, review fixes | ✅ smoke 24/24 incl. restricted boards |

**Board access in production (2026-12-04):** backup `production-…18-53-23` (verified, 862 rows); backfill
re-validation 0 rows; contract, audit, hardening and guard migrations applied, data preserved; access
policies applied in one transaction; the old app was verified under the new policies (17/17) before merge; after
merge, QA provisioned a restricted board and a no-access member, and the smoke passed 24/24. All 14
customer boards remain WORKSPACE and there are no customer board roles, so effective permissions are unchanged.

| 2026-12-04 | #29 | `af47a8a` | Security follow-up: admin-only membership updates (015), click-time attachment links (60–120 s) | ✅ smoke 24/24 |
| 2026-12-04 | #30 | `273bc96` | BUG-1 fixed: labels created/assigned/managed from the task panel, label filter | ✅ smoke 24/24 |
| 2026-12-04 | #31 | `11fac34` | Task IDs expand: triggers + backfill (20 board prefixes, 30 tasks numbered; re-run 0) | ✅ |
| 2026-12-04 | #32 | `88064b7` | Task IDs contract (NOT NULL + unique) + UI, copy, search by ID, prefix setting | ✅ smoke 24/24 |
| 2026-12-04 | #33 | `682d473` | Workflow categories (additive; no existing figure changed) | ✅ smoke 24/24 |
| 2026-12-04 | #34 | `f3a993a` | Owner + collaborators; backfill 2026-12-card-owners (7 tasks; re-run 0) | ✅ smoke 24/24 |
| 2026-12-04 | #35 | `cac3c00` | Smoke: task ID, owner, search by ID, categories | ✅ smoke 27/27 |
| 2026-12-04 | #36 | `8ff6c05` | List/Table view | ✅ smoke 28/28 |
| 2026-12-04 | #38 | `6b6c3f4` | CSV import + List export; smoke import check (validation only) | ✅ smoke 29/29 |
| 2026-12-05 | #39 | `38b9d85` | Task dependencies: migration, RLS 016, backfill (0 rows), UI | ✅ smoke 29/29 (after 2 transient failures, see note) |
| 2026-12-05 | #41 | `63ead95` | Workstreams: backup (1005 rows) → migration → RLS 017 → merge; settings, panel, board/List filter + group, CSV | ✅ smoke 30/30 |
| 2026-12-05 | #42 | `9e1da56` | Inline sub-tasks (2.6); A1 confirmed fixed | ✅ smoke 30/30 |
| 2026-12-05 | #43 | `84df839` | My Work sections (2.7) + calendar-day date fix (display only) | ✅ smoke 31/31 |
| 2026-12-05 | #45 | `6cc526d` | Roadmap: Phase 4 (branding, website, product design) added; later phases renumbered | ✅ docs |
| 2026-12-05 | #46 | `1413dce` | Board templates v2 (3.1–3.7): backup (1040 rows) → migration `template_architecture` → RLS 018 → merge; Phase 7 and 4.13 added to roadmap | ✅ smoke 32/32 |
| 2026-12-05 | #47 | `b766d0b` | Fix: seed and QA provisioning create boards as the acting member (prefix function needs a member); seed data on the v2 workflow. No migration | ✅ smoke 32/32 |

Note (#39): the first two post-deploy smoke runs failed at a sign-in wait (no-access member, then the
first check) with no app error; production endpoints answered 200 and the third run passed 29/29.
Treated as transient; to watch: if it recurs, raise the smoke's sign-in timeout and capture the
login page on failure.

**Production QA (live since 2026-12-04):** `qa:account:prod` provisioned
`qa-admin@` / `qa-member@kelbara.test` and the isolated "Kelbara QA"
workspace (5 boards, one per template). `qa:smoke:prod` passes 29/29 (was 17)
(admin + member) and runs after every deploy. Re-runs are idempotent and
leave no data behind.

**Production verification:** `npm run qa:smoke:prod` signs in as the
dedicated QA account, refuses to act outside the "Kelbara QA" workspace,
and checks dashboard, board, task create/edit, quick actions, views,
cleanup and client errors. It needs the QA account above.

### B1 — PR 2 Board UX (`feat/phase1-board-ux`)

1.4, 1.5, 1.5a and 1.6 above. Browser-verified: tabs and current state,
settings menu → anchors, New task (board-scoped; Blank board explains
itself), quick actions (priority, assign me, move, archive), collapse +
density persisting across reloads, dark mode, phone (no page overflow),
0 console errors. Unit 72/72, integration 129/129.

Known: the fixed priority colours (`PRIORITY_META`) have low contrast in
dark mode, especially "Medium" (older issue, logged for 5.x
accessibility). Closing a card panel opened via `?card=` leaves the
parameter in the URL (older behaviour).

### N1 — PR 3 Sidebar & navigation (`feat/phase1-sidebar`)

See 1.3. `board.list` now includes each board's columns (id, name, flags)
for quick-create; `/onboarding?new=1` lets existing members create another
workspace. The QA smoke's workspace guard now reads the switcher's
accessible name, and the smoke reports login rate limiting clearly.
Browser-verified: recent ordering, pin, switcher, quick-create task,
collapse persisting across reloads, keyboard-focus tooltip and expand,
dark mode, phone drawer, 0 console errors.

Known: pinned and recent boards are per device (localStorage). Server-side
favourites would be a later additive table.

### P1 — PR 4 Task detail panel (`feat/phase1-task-panel`)

See 1.7. `card.byId` / `listByBoard` include the card's column (name and
done flag) for the status line. Browser-verified: status line, picker
search + Enter + Backspace, section collapse persisting across reload,
Activity collapsed by default, dark-mode priority contrast, phone (no
overflow), 0 console errors.

Known: on archived cards the section toggles sit inside the read-only
fieldset, so they can't be toggled there.

### Bug backlog

| ID | Reported | Priority | Bug | Expected | Plan | Status |
|---|---|---|---|---|---|---|
| SEC-1 | 2026-12-04 (review) | Low | Realtime DELETE events for cards and columns reach subscribers of the board channel without RLS filtering, but carry only primary keys | No data beyond ids | Accepted (Supabase limitation); revisit if realtime moves to broadcast channels | 📝 documented |
| SEC-2 | 2026-12-04 (review) | Low | Audit rows of cards hard-deleted before board access (#27) have no board, so they're workspace-scoped | History of deleted restricted cards stays restricted | Not recoverable for pre-#27 rows (the card and its board are gone); all rows written since keep their board | 📝 documented |
| SEC-3 | 2026-12-04 (review) | Low | `insert_own_membership` lets a signed-in user insert their own membership into any workspace id at the DB level; only reachable through the API's invite and onboarding paths (API roles have no direct grants in production) | DB-level inserts limited to valid invites and new workspaces | Candidate: move invite acceptance and workspace creation to SECURITY DEFINER functions, then drop the broad insert policy | ⬜ follow-up |
| BUG-1 | 2026-12-04 (owner) | Medium | Task panel shows "Labels · No labels yet" with no way to create or assign labels | Users with edit access can create, select, assign and remove labels from the task panel | Next cycle after board access: a searchable label picker in the panel (reuse `label.create` / `card.setLabels`; create-inline when no match; editors only on restricted boards) | ✅ fixed: task-panel LabelPicker (search, create with colour, assign/remove, admin rename/recolour/delete), label filter on the board, viewers read-only (API + UI), 4 tests |

### M8a — Board access, expand phase (`feat/board-access-expand`)

Architecture validation (owner requirement 3): denormalized `board_id` is
needed. Without it, child-table RLS would need a per-row subquery into
`cards` (nested RLS, unindexable; `card_labels` already works that way).
With it, every policy stays a single-table `board_id = any(readable set)`
check backed by an index. Scope: comments, checklist_items, attachments,
card_assignees, custom_field_values, card_labels, audit_logs,
notifications, automation_runs (from the card) and custom_field_definitions
(from the card type, so field names don't leak).

Integrity is enforced in the database, not trusted from clients:
- BEFORE INSERT/UPDATE triggers derive `board_id` from the parent on every
  write (overriding any supplied value) and reject a workspace mismatch.
- Cards' and card types' `board_id` and `organization_id` are immutable
  (trigger).
- These are triggers rather than composite foreign keys, because Prisma
  doesn't model the latter and would try to drop them.
- `board_members` has RLS enabled with no policy (deny-all) until the
  policies ship.

Backfill `prisma/backfills/2026-12-board-ids.sql` (+ `.check.sql`): only
`UPDATE … SET board_id … WHERE board_id IS NULL`; 11 integrity pre-checks
(stop on any inconsistency), 20 post-checks (no NULLs, no mismatches), one
transaction, data-preservation check. Non-interactive approval is bound to
the files' checksum (`backfill-sql:2026-12-board-ids@<sha12>`). Locally:
208 rows filled, second run 0 (repeatable). Concurrent writes during the
backfill are covered by the triggers.

Release sequence: verified backup → expand migration → backfill → merge
(this PR) → contract migration (NOT NULL) + policies + app (M8b).

### M8b — Board-level authorization (`feat/board-access`)

**Permission matrix** (enforced by Postgres RLS; the API mirrors it in
`src/server/board-access.ts` for clear errors and non-RLS actions):

| Action | Viewer | Editor | Manager | Workspace admin | Workspace member, WORKSPACE board | Member without role, RESTRICTED board |
|---|---|---|---|---|---|---|
| See board, tasks, comments, checklists, fields, activity, files | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ (board invisible) |
| Create/edit tasks, comments, checklists, files, labels, assignees; move; archive/restore | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Columns, card types, custom fields | ❌ | ❌ | ✅ | ✅ | ✅ (as before) | ❌ |
| Sign-off gates, automations | ❌ | ❌ | ✅ | ✅ | ❌ (admin-only, as before) | ❌ |
| Visibility, board members and roles | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| Permanently delete archived tasks, delete board | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ |
| Approver / assignee eligibility | approver needs edit; assignee needs read | | | | | |

No escalation: board members must be active members of the board's
workspace (checked in the API and in the `board_members` policy),
workspace admins always manage every board and can't be given or lose
board roles, and visibility can only be changed by managers or admins (a
DB trigger guards this even against direct SQL).

**Coverage:** board list/URL/task URL, search, dashboard, My Work,
backlog, calendar, timeline (all RLS); comments, checklists, custom field
definitions and values, attachments + storage files (014) + 10-minute
signed URLs, labels, assignees, parent/blocking (same-board only), sign-off,
audit history, notifications (fan-out filtered, and reads filtered once
access is revoked), email reminders and overdue automations (011/012 skip
people without access), realtime (RLS under `authenticated`), CSV export
(client data, RLS), archived tasks, board settings by role.

**Independent security review** (separate reviewer agent; Codex isn't
available in this environment), done twice: a full review, then verification
of the fixes.
- **Critical, pre-existing, live:** a member could promote themselves to
  workspace admin through `membership.updateRole` from another workspace
  they own. Fixed and released first as hotfix PR #26 (`1aee916`), with a
  regression test that fails on the old code. Production audit history
  shows **zero** role changes ever, so it was never exploited.
- **Medium:** deleted restricted cards' history fell to workspace
  visibility, and `apply.ts` applied policies non-atomically. Fixed:
  board-preserving trigger with `board_id` fixed once set; board-tagged
  board, column, access and deletion audit rows; re-tagging on restrict;
  one-transaction apply.
- **Low:** fixed:
  - templates from a viewer or into another workspace;
  - automation targets without access;
  - borrowing another board's column, type or field;
  - storage org check;
  - config-table and audit/automation-run policy tightening.
- **Speculative direct-API (PostgREST) findings:** not applicable to
  production. `anon` has no write grants and `authenticated` has zero write
  grants in the public schema (read-only check). Local Supabase defaults
  differ.
- Accepted: realtime DELETE events carry only primary keys; signed URLs
  live up to 10 minutes after revocation; history of cards hard-deleted
  before this release can't be re-attributed to a board.
- Follow-up (owner decision, outside this scope): make the `memberships`
  UPDATE policy admin-only as defence in depth (the API is fixed).

**Rollout (expand → contract):** (done, PR #25) expand migration + backfill.
This PR: verified backup → contract + audit-enum migrations →
`db:sql:prod -- 013 011 012 014` (one transaction) → merge/deploy → QA
smoke incl. restricted boards. The currently deployed app stays
compatible at every step: triggers fill `board_id` for its inserts, and
with every board still WORKSPACE the new policies grant exactly the old
access. Restricted boards only become possible once the new app (with the
Access UI) is live.

**Rollback / forward recovery:** an app rollback (Vercel) is safe:
restriction lives in Postgres, so older code can't expose restricted
boards. Never revert 013/014 while any board is RESTRICTED. If the policies
must be rolled back, first set every board to WORKSPACE (with owner
approval, since that widens access), then re-apply 002/004/011/012 from
the previous commit. The contract migration (NOT NULL) needs no rollback;
dropping it isn't required for any app version.

### S3 / M8 — Board-level access control (design only — not implemented)

- `Board.visibility` enum `WORKSPACE` (default; **every existing board**,
  so zero behaviour change) | `RESTRICTED`.
- `BoardMember(organizationId, boardId, userId, role VIEWER|EDITOR|MANAGER)`.
- Effective role: org ADMIN → MANAGER on all boards. WORKSPACE board →
  org MEMBER = EDITOR (today's behaviour). RESTRICTED → only `BoardMember`
  rows (+ admins). External collaborators = org MEMBER whose boards are
  restricted (a future GUEST org role can't see WORKSPACE boards).
  `Contact` stays a non-login entity.
- RLS: `app.readable_board_ids()` / `app.editable_board_ids()` (SECURITY
  DEFINER, same pattern as `app.current_org_ids()`). To keep the
  "single-table check" convention, denormalize `board_id` onto
  `comments`, `checklist_items`, `attachments`, `card_assignees`,
  `custom_field_values`, `card_labels`, `audit_logs` (additive + backfill).
- Coverage: API (service `assertBoardAccess`), Postgres RLS, search /
  dashboard / My Work / exports (inherit RLS), realtime (inherits RLS on
  `cards`/`columns`), notifications (fan-out skips recipients without
  access; reads filtered by card's board), attachments (storage policy
  joins `attachments` row → board), related-task pickers (parent,
  blocked-by, dependencies) only list readable cards.
- Needs changes in `prisma/rls/` (owner approval required) and a
  tenant/board isolation test per table.

### T1 — Template versioning & opt-in upgrades (design; superseded by 3.7)

- Each code template gets `version: number`; seeded rows record
  `WorkflowTemplate.sourceVersion` (additive, nullable → existing rows = 1).
- New workspaces seed the latest version. Existing workspaces keep theirs.
- Board-creation page shows "Template update available" to admins when
  `sourceVersion < code version`, with a preview diff (columns, card types,
  fields). Adopting updates **only that workspace's template row**; boards
  are never changed. A separate, explicit per-board "apply" path may come
  later (e.g. adopting status categories).

### Phase 2 schema batch (shipped; M6 optional polish still open)

| ID | Change | Notes |
|---|---|---|
| M1 | Stable board key: `Board.key` (unique per org) | Replaces SHT.NN display ordering; backfill from name initials + de-dupe |
| M2 | Task IDs: `Board.nextCardNumber`, `Card.number`, `Card.key` | Atomic counter, never reused, backfill by `createdAt` |
| M3 | `Card.ownerId` | No automatic owner backfill |
| M4 | `CardDependency` | Migrate `blockedByCardId` rows; cycle check |
| M5 | `Column.statusCategory` | Unlocks "In progress"; template-driven; existing boards null until set |
| M6 | Audit enum values `CARD_ARCHIVED/RESTORED` | Optional polish over S2 |
| M7 | Blocker metadata | `blockedSince` derivable from latest `CARD_BLOCKED` audit row → **no column needed** unless audit retention changes |
| M8 | Board access | See S3 |
| — | Workstreams | Shipped as a board-scoped `workstreams` table (#41); labels stay org-scoped tags |

---

## Tracker

DB = database impact (None / Additive migration / Data backfill).

### Phase 1 — Core UI & UX (P1)

| ID | Feature | Existing | Proposed | Deps | DB | Impl |
|---|---|---|---|---|---|---|
| 1.1 | Preserve visual identity | ✅ tokens, blueprint grid, Plex Mono metadata | Reuse tokens; no new palette | — | None | ongoing |
| 1.2 | Org dashboard redesign | 🟡 per-board open/blocked/overdue only | Header + summary strip (Total/Open/Completed/Blocked/Overdue), board overview w/ completion %, upcoming deadlines, needs attention (overdue/blocked/unassigned/awaiting sign-off), recent activity from AuditLog. Aggregate in SQL (`groupBy`/`count`), not JS. "In progress" waits on 1.5b | — | None | ⬜ |
| 1.2b | "In progress" metric | ❌ no column semantics beyond done/blocked/sign-off | Nullable `Column.statusCategory` enum (TODO/IN_PROGRESS/REVIEW/DONE) set by templates and editable in column settings; existing boards stay null (counted as Open) unless an explicit backfill is approved | 3.1 | Additive migration (+ optional backfill) | ⏸ |
| 1.3 | Sidebar & navigation | ✅ | Collapsible icon rail (per-user pref) with accessible tooltips (aria-label + hover/focus tooltip); workspace switcher (all workspaces + New workspace via `/onboarding?new=1`); quick create (task via the shared dialog, board); My Work open-task count; pinned + recent boards per user and workspace (localStorage, v1 per device); clear `aria-current` states; mobile drawer with everything | — | None (v1) | ✅ N1 |
| 1.4 | Board header | ✅ | Shared `BoardHeader` on all five board pages: name, description, view tabs with current state (Board · List · Backlog · Calendar · Timeline), settings menu → settings sections (columns, card types, custom fields, automations, archived), primary New task (board-scoped dashboard dialog) | — | None | ✅ B1 |
| 1.5 | Kanban improvements | ✅ | 280px columns; header stays visible while the card list scrolls (`max-h` + inner scroll, sm+); name truncation + tooltip; collapsible columns (still drop targets); empty-column states (incl. filtered / sign-off); compact density toggle. Prefs per user (`src/lib/prefs.ts`): collapse per board, density per workspace | 1.4 | None | ✅ B1 |
| 1.5a | Progress bar accuracy (A2) | ✅ | Done segments green, open segments alternating neutral, label "N of M done · P%" (or "no Done column") | — | None | ✅ B1 |
| 1.6 | Card redesign | ✅ v1 | Overdue badge with text, attachment count, "⋯" quick actions (priority, assign/unassign me, move to column with sign-off gate, archive), compact variant. Task ID after 2.2; board-level metadata config later | 2.2 | None (v1) | ✅ B1 |
| 1.7 | Task detail panel | ✅ v1 | Status line (parent link, column, type, priority, blocked + since, sign-off); searchable assignee picker (keyboard); date clear buttons; collapsible Attachments / Checklist (n/m) / Comments (n) / Activity (collapsed by default), per-user; theme-aware AA priority colours everywhere (`PRIORITY_META.text`); archive/restore and read-only from S2. Owner picker added with 2.4 | 2.4 | None | ✅ P1 |

### Phase 2 — Core PM capabilities (P2)

**Status (2026-12-05): complete.** 2.0–2.8 released (#33–#43), each with a verified backup where the schema changed and an authenticated production smoke after deploy. Next: Phase 3 (templates).

| ID | Feature | Existing | Proposed | Deps | DB | Impl |
|---|---|---|---|---|---|---|
| 2.1 | List / Table view | ✅ | `/boards/:id/list`: ID, title, status, type, priority, owner, collaborators, start/due, labels, blocked, checklist, opt-in custom-field columns; inline edit (title, status, type, priority, owner, dates, blocked) via existing endpoints; sort (aria-sort), find + board filters, group by status/owner/priority/type; column visibility + resize (pointer/keyboard), ID/Title pinned ≥ sm; bulk status/priority/owner/archive (per-task, failures reported); prefs per user+board (localStorage, like density — not synced across devices). Backlog kept as-is | 1.4 | None | ✅ #36 |
| 2.2 | Human-readable IDs | ✅ | Board `key_prefix` (derived: CON / IT / OPS…, unique, never reused; managers can change it for new tasks), `next_card_number` counter under a row lock in a DB trigger, `cards.number` + stored `key` (CON-001), immutable (trigger) and unique (board+number, workspace+key). Existing tasks numbered by creation time (backfill `2026-12-task-keys`, prod: 20 boards, 30 tasks). Shown on cards, panel (copy), My Work, search palette, CSV, List; search by ID (`con-1` → CON-001) | — | Expand + backfill + contract | ✅ #31 + #32 |
| 2.0 | Workflow categories | ✅ | `columns.category` (Not started / In progress / In review / Completed / Cancelled), independent of column names; set in board settings (configure access, as the Done toggle was). Completed/Cancelled close a task (`is_done_column` kept in sync, legacy toggle still works). Additive: existing columns stay uncategorised (done column = Completed), so no figure changed. Completion excludes cancelled; dashboard open-by-stage; cancelled never overdue; progress bar + column badges | — | Additive enum column | ✅ #33 |
| 2.3 | Workstreams | ✅ | Board-scoped `workstreams` (name, colour, position; unique name per board) + nullable `cards.workstream_id` (ON DELETE SET NULL). Trigger `kelbara_check_card_workstream`: a task's workstream must be on its board. RLS 017 = same rules as columns/card types (read = board readers; add/edit/delete = configure). Board settings: add, rename, recolour, reorder, delete (tasks just lose it). Task panel picker; card chip; board + List filter (incl. "No workstream") and group by (board order); List column (only on boards that use them) with inline edit + sort; CSV export column + import field (must already exist). Labels stay cross-cutting tags. `tests/workstreams.test.ts` (incl. app_user isolation + other workspace), unit tests for grouping/sort/import; smoke sets one on the QA task | 3.1 | Additive (new table + nullable column, no backfill) | ✅ |
| 2.4 | Responsible owner + collaborators | ✅ | Nullable `cards.owner_id`; owner is always an assignee (DB check trigger + clear-on-unassign trigger), other assignees = collaborators, so assignee behaviour is unchanged. `card.setOwner` (edit access; owner must see the board; auto-assigns + notifies). Backfill `2026-12-card-owners`: sole person assignee → owner; multi-assignee tasks left without (prod: 7 tasks). Panel owner picker, owner ring on cards, owner filter + swimlanes, My Work "I own / I collaborate on" + badge, List column, CSV column | — | Additive + reviewed backfill | ✅ #34 |
| 2.5 | Dependencies | ✅ | `card_dependencies` (BLOCKS / RELATES), workspace-wide incl. cross-board. RLS 016: read = both boards readable; add = edit waiting task's board + read blocker's; remove = edit either; no update. Trigger derives both board ids, refuses cross-workspace. No loops via `app.dependency_creates_cycle()` (security definer, boolean only, sees hidden boards) + per-workspace advisory lock. Link by typed ID; finishing with open blockers allowed but warned; "Waiting on" on cards + List column; panel section. Backfill `2026-12-blocked-by-dependencies` (prod: 0 links existed); `blocked_by_card_id` kept | — | New table + RLS + backfill | ✅ #39 |
| 2.6 | Subtasks | ✅ | A1 was already fixed (`789280c`, full-depth loop check). Panel: "Add a sub-task" inline (`card.addSubtask`: same board, first open column, inherits the parent's workstream, edit access, live parent only); sub-task rows show task ID, status column and blocked; section explains sub-tasks (own status/owner/dates, roll up) vs checklist (steps inside this task); "Parent task" label. `tests/subtasks.test.ts`; smoke checks the field | — | None | ✅ |
| 2.7 | My Work | ✅ | Sections, each task in exactly one, by precedence: awaiting my sign-off (incl. tasks I'm approver on but not assigned) → overdue → due today → blocked → upcoming (7 days) → later/no date → recently completed (7 days; date of the move into the closed column from the audit log; cancelled excluded; folded by default). Role filter (everything / I own / I collaborate on), board filter, blocked only, sort within sections; workstream + "Your sign-off" badges. Also fixed calendar-day handling app-wide (`src/lib/dates.ts`): due dates are stored as UTC midnight, so card faces / Backlog / My Work showed the previous day west of UTC, "due today" read as overdue, and Calendar/Timeline could shift a day east of UTC. `tests/my-work.test.ts`, unit tests incl. 3 time zones; smoke visits My Work | 2.4 | None | ✅ |
| 2.8 | CSV import/export + bulk | ✅ | List → Import: file ≤ 2 MB / 200 tasks, column matching (export headers + synonyms), check, import. Server re-validates every row (statuses, types, existing labels, people who can see the board, contacts; YYYY-MM-DD dates; no sign-off columns); nothing auto-created; any error → nothing written; one transaction, audit tagged `csv-import`; no notifications/automations on import. List → Export: selected or shown tasks, round-trips. Bulk status/priority/owner/archive in List (#36) | 2.1 | None | ✅ #38 |

### Phase 3 — Templates (P3)

**Status (2026-12-05):** 3.1–3.7 implemented in one release (see release log). System templates are versioned specs in `src/server/templates` (v2). Existing boards and workspace templates are unchanged, and nothing upgrades automatically: 5Spice boards stay as they are unless a board manager reviews and applies an update.

| ID | Feature | Existing | Proposed | Deps | DB | Impl |
|---|---|---|---|---|---|---|
| 3.1 | Template architecture | ✅ | Spec = workflow columns with categories, task types, workstreams, custom fields (optionally per task type), default labels, suggested prefix, optional sign-off, use case, description, default view; versioned in code. Workspace templates store the same shape in `workflow_templates.spec`; legacy rows fall back to their columns/card-type tables. `src/server/templates/plan.ts` (pure): resolve, choices, field placement, upgrade plan. Shared components never branch on a template key | 1.2b, 2.3 | Additive: `boards.template_version`, `workflow_templates.spec`; RLS 018 `app.suggest_board_prefix` | ✅ |
| 3.2 | Construction template | ✅ | v2: Backlog → Scheduled → In Progress → Inspection / Review → Complete (sign-off, optional at creation). 9 task types incl. Punch List as a type (not a column), RFI, Submittal, Change Order. 7 workstreams. Fields: Contractor / Vendor, Estimated / Actual Cost (cost-bearing types), Permit Reference (Permit), Inspection Reference (Inspection); location uses the built-in Location field. Prefix CON. Labels: Safety, Weather delay | 3.1 | None (code) | ✅ |
| 3.3 | Software template | ✅ | "Software Development" v2: Backlog → To Do → In Progress → Code Review → QA / Testing → Done. 8 types (Epic, Story, Feature, Bug, Task, Improvement, Technical Debt, Incident). 5 workstreams. Fields: Story Points, Environment (select), Release Version, Repository, Pull Request URL, each on the relevant types. Prefix DEV. **No sprints** | 3.1 | None (code) | ✅ |
| 3.4 | General PM template | ✅ | v2: To Do → In Progress → Review → Done. 7 types (Task, Milestone, Meeting, Decision, Issue, Approval, Deliverable). Workstreams Planning / Execution / Operations. Fields: Stakeholder, Estimated Effort, Deliverable Reference. Prefix PRJ. Label: Risk | 3.1 | None (code) | ✅ |
| 3.5 | Blank | ✅ | Creates nothing (no columns, types, workstreams, labels or fields); prefix derived from the board name by the existing trigger. Inline column suggestions on an empty board are deferred to Phase 4 onboarding (4.8) | 1.4 | None | ✅ |
| 3.6 | New Board UX | ✅ | Template cards with use case; preview of description, workflow (sign-off marked), task types, workstreams and fields (with the types each applies to); options: add workstreams / fields / labels, require sign-off; task-ID prefix with live suggestion (editable, must be free). Opens the template's default view. Workspace templates listed (deletable); seeded built-in rows superseded by the system templates | 2.2 | None | ✅ |
| 3.7 | Versioning & upgrades | ✅ | Boards record `template_key` + `template_version` (older boards made from a workspace's built-in row count as v1). Board settings → Template: preview, then explicit apply. Adds only missing task types, workstreams, fields (per type) and workspace labels (matched by name, ignoring case); fills unset column categories only where the open/closed meaning agrees; never renames, removes or changes anything and never adds workflow columns (listed as differences); idempotent; needs configure access. Supersedes the T1 design | 3.1 | Additive | ✅ |

### Phase 4 — Enterprise SaaS Branding, Website & Product Design (P4)

**Status:** ⏸ awaiting design approval (4.11). Research, audit and the
design proposal are delivered as a working prototype with sample data
(`docs/design/phase4/`, opened with `index.html`; also published privately
for review). Recommendation: Direction A “Tidewater”, the Keystone mark,
“Work, shaped to fit.” After approval, implementation continues under the
standing release authorization in releases R1–R8 (see the proposal).

**Platform-wide requirement.** Phase 4 is not only a marketing-site
redesign. The approved brand and design system extend through the entire
authenticated app (every board, dashboard, task panel, view, settings page
and interaction), and moving from the public site into the app must feel
seamless. Jira, Asana, Monday.com and Linear are quality benchmarks for the
app as well as the site. Existing functionality, permissions, customer data
and board configurations are preserved. Phase 4 is complete only when both
the public website and the authenticated app meet the approved standard.

**Guardrails (all of Phase 4).**
- Zero additional infrastructure cost; stays on Vercel + Supabase.
- No new frontend frameworks, no rewrites of working functionality, and no
  backend rewrites or migrations for cosmetic changes.
- No paid fonts, analytics or marketing services.
- No pricing, paid plans, billing or monetization changes without approval.
- No fabricated social proof: no fake testimonials, customer logos, adoption
  statistics or performance metrics, no unsupported certifications or
  compliance claims, and nothing about unreleased functionality.
- Public demos use synthetic data only, never real customer or 5Spice data,
  and never need authenticated production workspaces.
- Legal pages (privacy, terms) are flagged for review before publication.
- Incremental, independently testable releases rather than one big-bang
  redesign. Urgent security and stability fixes are never deferred for
  Phase 4.

| ID | Item | Scope | DB | Impl |
|---|---|---|---|---|
| 4.0 | Strategic objective | A premium, commercially credible work-management SaaS whose first impression at kelbara.com stands alongside Jira (enterprise credibility), Asana (outcome-driven storytelling), Monday.com (versatility, engaging demos), Linear (visual precision) and Notion (simplicity). These are benchmarks, not templates: Kelbara needs its own distinctive identity, and must not read as a personal project, portfolio, internal tool, generic SaaS template or MVP | None | ⬜ |
| 4.1 | Competitive research & design audit | Review the current public site, the authenticated app and the five benchmark sites (positioning, navigation, typography, hierarchy, demos, responsive layouts, conversion). Gaps in branding, typography, layout, navigation, hierarchy, content and product presentation, on desktop, tablet and mobile. Audit existing tokens, components and theme architecture for reuse. Document findings and a cohesive direction | None | ✅ in proposal |
| 4.2 | Brand identity & positioning | **Assets:** custom logo, wordmark, standalone symbol, favicon, app icon, light/dark variants, social sharing assets, usage guidelines, illustration and iconography style. At least three distinct logo concepts with a recommendation: simple, scalable, commercial, not generic or AI-looking, not resembling competitors. **Messaging** (starting points, to refine): Kelbara · tagline "Work, shaped to fit." · hero "The way you work. Reimagined." / alt "Your work. Your workflow." · promise "One platform. Every team. Your way." · philosophy "Same board. Different job." · category "Adaptive Work Management Platform" · CTAs "Get started free" / "Explore the platform". Industry-agnostic positioning, not a construction-only or software-only tool | None | ⏸ proposed (Keystone) |
| 4.3 | Premium design system | Shared by site and app. Covers: brand, accent and semantic colours; type hierarchy; tokens; spacing and sizing scales; radius; shadows and elevation; surfaces; iconography; buttons and form controls; cards and tables; dialogs and dropdowns; navigation; status indicators; tooltips; loading/skeleton, empty and error states; interaction and animation guidelines; light and dark themes. Evaluate modernising the existing blueprint identity (deep navy, blueprint blue, neutral canvas, complementary accents). No excessive gradients, glassmorphism or decorative motion. Free, commercially licensed fonts only. All future features follow it | None | ⏸ proposed (3 directions) |
| 4.4 | Landing page redesign | **A** Responsive, accessible nav (Product, Solutions, Templates, Resources, Company, Log in, Get started free) with dropdowns where useful. **B** Hero: benefit headline, supporting copy, both CTAs, large realistic product showcase, generous width, purposeful motion; never empty-feeling. **C** Interactive product showcase: Kanban, List, Calendar, Timeline, dashboard, My Work, task details, workstreams, dependencies, ownership; switch views and industry examples where practical; synthetic data; reuse app components where practical. **D** Solutions: software, construction, business operations, general PM, IT/infrastructure, marketing, small business, cross-functional. Advertise only templates that exist; show flexible configuration for the rest. **E** Outcome storytelling: see the bigger picture · work your way · keep every project moving · know who owns what · bring teams together · collaborate with confidence. Alternating layouts and real previews, not repetitive card grids. **F** Template showcase (Construction, Software Development, General PM, Blank) with previews, use cases and contents, explorable before signup where practical. **G** Security & collaboration in business language, verified features only: workspace isolation, restricted boards, board roles, controlled attachment access, activity history, ownership, sign-off. **H** FAQ, answered only from released functionality. **I** Final CTA ("Great work starts here."); "No credit card required" only while accurate. **J** Footer: product, features, solutions, templates, resources, company, contact, privacy, terms. No broken links or placeholder pages | None | ⬜ |
| 4.5 | Public website architecture | Evaluate: **Product** (overview, workflows, views, tasks, dashboards/reporting, collaboration, security and permissions); **Solutions** (software, construction, business operations, general PM, IT/infrastructure, others where appropriate); **Templates** (gallery, previews, industry configurations, custom templates); **Resources** (getting started, docs, help, FAQ, release notes / what's new); **Company** (about, contact, privacy, terms). Meaningful pages only; consolidate rather than pad the nav. Legal content flagged for review | None | ⬜ |
| 4.6 | Marketing content & brand voice | Rewrite public content: professional, confident, clear, concise, benefit-led and approachable, for decision-makers and for technical and non-technical readers. Differentiators: adaptive workflows, industry templates, multiple views, workstreams, dependencies, ownership, collaboration, approvals, board permissions, visibility of deadlines and blockers, flexible organisation. No generic AI copy, jargon, unsupported claims or fabricated social proof. Credibility comes from product quality, transparency and real demos | None | ⬜ |
| 4.7 | Authenticated app visual redesign | Audit and refresh the whole app: dashboard, sidebar and navigation, workspace switching, Kanban, List, Backlog, Calendar, Timeline, My Work, task panel, task creation, search, notifications, board and workspace settings, members, template picker, board creation, workstreams, labels, login/signup, onboarding, and empty/loading/error states. Improve typography, hierarchy, density, spacing, consistency, navigation, status indicators, cards, tables, forms, accessibility, responsiveness and light/dark mode. **Dashboard:** overview, metrics, progress, deadlines, blocked/overdue, activity, needs-attention, with metrics kept accurate. **Kanban:** headers, cards, IDs, priority, labels, owner/collaborators, workstreams, blocked, checklist, drag feedback, compact/comfortable. **List:** polished spreadsheet feel for Excel migrants, keeping sort/filter/group/inline edit/bulk. **Task panel:** clear hierarchy (title and ID, status, owner, collaborators, priority, dates, workstream, dependencies, fields, sub-tasks, checklist, attachments, comments, activity) without showing everything at once, respecting template config and permissions | None | ⬜ |
| 4.8 | Login, signup & onboarding | Branded login, signup, password reset, email verification, workspace creation, first board, template selection, empty workspace and first-run guidance. Consider optional sample workspaces and guided tours. Keep existing auth and security controls; no mandatory steps that delay access | None expected | ⬜ |
| 4.9 | Accessibility, responsiveness & polish | WCAG AA contrast; accessible type; keyboard navigation and focus states; screen-reader support; responsive desktop, tablet and mobile; touch targets; reduced-motion; accessible forms and dialogs; consistent feedback and errors; designed light and dark themes; light, purposeful motion. Mobile designed deliberately, not a compressed desktop | None | ⬜ |
| 4.10 | SEO, performance & social sharing | Titles, meta descriptions, Open Graph, branded social images, sitemap, robots, canonical URLs, semantic HTML, appropriate structured data, image and font optimisation, Core Web Vitals, mobile performance, bundle size, public site speed. Authenticated workspace content never indexed. No paid analytics or third-party bloat | None | ⬜ |
| 4.11 | **Brand & design approval (checkpoint)** | Proposal for the owner's review, with real mockups or a local prototype where practical: 1 competitive analysis · 2 current design audit · 3 three logo concepts · 4 recommended logo and wordmark · 5 colour palette · 6 typography · 7 messaging and tagline · 8 desktop landing mockup · 9 mobile landing mockup · 10 nav and sitemap · 11 dashboard mockup · 12 Kanban mockup · 13 List mockup · 14 task panel direction · 15 login/signup direction · 16 light/dark examples · 17 before/after comparisons. One cohesive recommended direction, with the reasoning. **The only extra approval checkpoint**: after approval, implementation continues autonomously unless a release-policy exception applies | None | ⏸ proposal delivered 2026-12-05; awaiting approval |
| 4.12 | Implementation, validation & release | After 4.11 approval: design system → brand assets → public site and content → product demos → app refresh → auth and onboarding → accessibility and performance. Visual and functional regression; desktop, tablet and mobile; light and dark; customer functionality verified; authenticated prod smoke; public nav, metadata and conversion checks. Incremental releases through the standard workflow (implement, test, commit, PR, merge, deploy, validate, update roadmap), keeping the backup, migration and security safeguards | None expected | ⬜ |
| 4.13 | Workspace administration & settings redesign | Turn Workspace Settings (today mostly rename) into a central admin area like Jira, Asana and Monday.com. **Sections:** General (name, logo, description, URL); Preferences (time zone, date format, start of week); Members & Access (members, invitations, roles); Boards (active, archived, restricted); Templates (workspace templates, defaults); Labels (central management); Notifications (reminders, defaults); Security (access controls, invitation policy); Activity Log (searchable admin audit history); Data & Storage (usage, attachments, exports); Advanced (ownership transfer, archiving, deletion safeguards). **Design:** own settings navigation, consistent section layouts, clear headings and descriptions, proper forms, logo and identity, save/cancel where needed, unsaved-change protection, responsive, light/dark, role-based visibility, clear confirmations for destructive actions. **Architecture:** Personal, Workspace and Board settings clearly separated; delivered within the 4.12 incremental releases. Audit and reuse existing APIs, permissions, components and tables; don't duplicate. Tag each item visual-only vs migration / new backend. **Phase 4 priorities:** branding (logo, description), regional preferences, centralised admin, consolidating existing settings. Larger backend work moves to Phase 5/6 (see 5.7, 6.6). Regional preferences must be honoured by dashboards, calendars, due dates and scheduled reminders. Storage metrics never expose other workspaces. Included in the 4.11 design proposal | Additive expected (workspace logo, description, time zone, date format, week start) | ⬜ |

**Quality bar at completion.** Credible commercial SaaS with a distinctive,
recognisable brand. Its value is clear to first-time visitors and shown
through realistic demos. Discovery and signup feel professional. The app is
cohesive and premium, fit to show prospective customers and decision-makers,
and matches established platforms' professionalism without copying them. A
product customers would confidently consider paying for, even while it's
free.

### Phase 5 — Advanced productivity (P5; previously Phase 4)

| ID | Feature | Existing | Proposed | DB | Impl |
|---|---|---|---|---|---|
| 5.1 | Recurring tasks | ❌ | `RecurrenceRule` + daily cron generation keyed `(ruleId, occurrenceDate)` unique → idempotent | New table + cron | ⬜ |
| 5.2 | Notifications | 🟡 assign/comment/mention/due/overdue/approval/automation | Preferences table; blocked + dependency-resolved types; digest de-dupe | Additive | ⬜ |
| 5.3 | Board reporting | 🟡 progress bar only | Status/workstream/owner breakdowns from live data; trends need history (AuditLog CARD_MOVED) | None | ⬜ |
| 5.4 | Timeline | 🟡 bars on date axis | Dependency lines, grouping, today line, zoom, unscheduled tray | None | ⬜ |
| 5.5 | Budget | 🟡 NUMBER/FORMULA/ROLLUP fields can already model cost | Board-level cost summary over designated fields; admin-only visibility needs a field-level permission flag | Additive | ⬜ |
| 5.6 | Custom templates | ✅ via 3.1 (categories, workstreams, fields); view prefs still open | Include fields/workstreams/view prefs once 3.1 lands | via 3.1 | ⬜ |
| 5.7 | Workspace admin, backend-heavy parts (from 4.13) | ❌ | Invitation policies (domain allow-list, who may invite), workspace notification defaults, searchable admin activity log over AuditLog, ownership transfer, workspace archive/delete with safeguards, data export | Additive | ⬜ |

### Phase 6 — Production maturity (continuous; previously Phase 5)

| ID | Item | Status |
|---|---|---|
| 6.1 | Security: tenant isolation tests per new table; markdown is `react-markdown` without raw HTML (safe default URL transform) ✅; CSV formula guard ✅; consider admin-only or creator-only hard delete (A9) | ongoing |
| 6.2 | DB safety: additive migrations only, migration files written but **never applied without approval**; no template auto-replacement on existing boards | ongoing |
| 6.3 | Performance: SQL aggregation for dashboard (A5); List view virtualization if boards exceed ~500 cards | ⬜ |
| 6.4 | A11y: status/priority never colour-only; keyboard dnd already announced; menus need focus management | ongoing |
| 6.5 | Tests: fix A4; integration tests per migration; Playwright lifecycle E2E (not yet in repo) | ⬜ |
| 6.6 | Workspace storage & usage metrics (from 4.13): attachment storage and usage per workspace, computed server-side and scoped to the workspace (never other tenants' data); reminders scheduled in the workspace time zone | ⬜ |

### Phase 7 — SaaS Monetization, Subscription Management & Platform Administration (P7)

**Status:** ⬜ design only; added 2026-12-05. **Kelbara stays free until the owner explicitly approves monetization.** No payments, commercial feature restrictions or paid infrastructure until then.

**Objective.** Prepare Kelbara to run as a commercially sustainable, multi-tenant SaaS with optional paid subscriptions.

**Requires explicit owner approval before:**
- activating payment processing, or production Stripe webhooks
- publishing pricing, or charging customers
- introducing paid feature restrictions, or changing existing customers' entitlements
- purchasing paid infrastructure

Existing users and workspaces stay unaffected until an approved monetization and transition strategy exists.

**Preparation during Phases 3–6 (standing):**
- Keep workspace-based tenancy and authorization; keep feature configuration extensible.
- Consider future entitlements when designing new features.
- Keep monitoring infrastructure usage and protecting against abuse.
- Do **not** build billing infrastructure early, or restrict existing features.

| ID | Item | Scope | DB | Impl |
|---|---|---|---|---|
| 7.1 | Subscription architecture | Workspace-based model: Free, Professional, Business, future Enterprise; per-member or per-workspace pricing; monthly/annual; trials; complimentary subscriptions; promotional discounts; configurable entitlements and resource limits; grandfathering existing customers; upgrades/downgrades. Pricing and limits are configuration, not hardcoded. Entitlements kept separate from user authorization and board permissions, and enforced server-side (not only in the UI) | New tables (when approved) | ⬜ |
| 7.2 | Stripe integration (when approved) | Stripe Billing: Checkout, recurring monthly/annual subscriptions, customer portal, invoices, payment methods, lifecycle, failed payments, discount codes, verified idempotent webhooks, reconciliation, test vs production isolation. No card data ever stored in Kelbara | Additive | ⏸ approval |
| 7.3 | Workspace billing administration | Billing & Subscription section in workspace settings (builds on 4.13): current plan, billable members, cost, cycle, usage vs limits, plan comparison, upgrade/downgrade, payment methods, invoices, cancellation. Authorized workspace roles only | Additive | ⬜ |
| 7.4 | Platform administration portal | Separate, highly restricted Super Admin portal: platform overview; users; workspaces; subscriptions; plans and entitlements; revenue analytics (MRR, ARR, churn, conversion); complimentary subscriptions and discounts; infrastructure and storage usage; feature flags; abuse monitoring; support tools; platform audit history. Separate from workspace admin. Strong authorization, MFA, least privilege, full audit logging. Platform admins get **no** automatic access to customer project content | New tables + roles | ⬜ |
| 7.5 | Usage metering & resource protection | Reliable tracking of members, active boards, tasks, attachment storage, automation runs, API usage, email notifications and other heavy operations. Rate limiting, abuse prevention, quota enforcement. All usage scoped by workspace (relates to 6.6) | Additive | ⬜ |
| 7.6 | Lifecycle & customer protection | Safe behaviour for trial expiry, failed payments, cancellation, downgrades, exceeded limits, member changes, workspace archiving, data retention and export. **Never delete customer data automatically** because a subscription lapses or a limit is exceeded. Reasonable grace periods and clear communication | — | ⬜ |
| 7.7 | Infrastructure & commercial readiness | Review Supabase/Vercel before charging: commercial-use terms; database, storage and auth limits; email delivery; backup and recovery; availability; monitoring and alerting; operating costs; privacy and legal; tax and invoicing. No paid services or plan changes without approval | None | ⬜ |
| 7.8 | Public pricing & conversion (once pricing approved) | Pricing page, monthly/annual toggle, feature comparison, plan selection, upgrade prompts, billing FAQ, transparent terms, all in the Phase 4 design system. Nothing unapproved published | None | ⏸ approval |


---

## Decisions & approvals log

| Date | Decision | Status |
|---|---|---|
| 2026-12-03 | Phase 1 ships **without schema changes**; anything needing a migration is grouped into Phase 2 "schema batch" for one approval | approved |
| 2026-12-03 | Prod Supabase (free tier, real 5Spice data) is production; integration tests, resets, seeds and migrations run against a local Supabase stack only; $0 infra | approved |
| 2026-12-03 | Board-level access control moved up: design now (S3), implement in schema batch | approved |
| 2026-12-03 | Archive over delete; permanent delete admin-only (S2) | proposed |
| 2026-12-03 | Workstreams: evaluate labels/custom fields before a new table | approved (evaluation pending) |
| 2026-12-03 | Sprints stay out (prior positioning decision); software fields via custom fields | proposed |
| 2026-12-03 | Recent/pinned boards in localStorage for v1, keyed by user + workspace; cross-device sync later | approved |
| 2026-12-03 | No List tab until the List view exists | approved |
| 2026-12-05 | Phase 7 (monetization, subscriptions, platform admin) added as design only; Kelbara stays free; payments, pricing, paid restrictions, entitlement changes, paid infrastructure and production Stripe webhooks each need explicit approval | approved |
| 2026-12-05 | Workspace administration & settings redesign added to Phase 4 (4.13); backend-heavy parts in 5.7 / 6.6; part of the 4.11 design proposal | approved |
| 2026-12-05 | New Phase 4 (enterprise branding, website & product design, app-wide) inserted after Phase 3; Advanced → Phase 5, Production readiness → Phase 6. One design approval checkpoint (4.11) | approved |

## Real-world validation scenarios (5Spice)

Use as manual/E2E scripts against a **test org only** — never create or
modify boards in the live 5Spice organization automatically. Scenarios:
Plano Construction (Construction), Plano Opening Readiness and Murphy
Operations (General PM), IT & Systems (Software or General PM). Task lists
as given in the brief.
