# Kelbara — Feature Tracker

A running list of what's actually built and verified vs. what's planned. Update this as features land — it's meant to be the source of truth for "what can I show/sell today," not a wishlist.

## ✅ Built (verified working, live on Vercel)

### Accounts & workspaces
- Sign up / log in with email + password
- Google OAuth button is wired up in the UI, but **not usable yet** — needs a Google Cloud OAuth client configured in the Supabase dashboard (Authentication → Providers → Google). No code work required, just dashboard config, whenever you want it.
- Onboarding flow: first-time users create their workspace (organization) right after signup
- Multi-tenant from day one: a user can belong to multiple workspaces (schema supports it), each with its own boards, members, and data
- Workspace resolved by URL slug (`/w/your-org`)

### Security & data isolation
- Every table scoped by `organizationId`
- Postgres Row-Level Security enforced at the database level (not just app-level checks) — verified live: a second user cannot see a first user's workspace even with a direct URL, confirmed by Postgres itself rejecting the query, not just the UI hiding it
- Audit log: board, column, and card actions (created/updated/moved/blocked/unblocked/deleted) are recorded with who did it and when (`AuditLog` table) — verified live, in the correct order, with correct actor/entity IDs

### Profile
- Signup now collects a full name (Google OAuth pulls it from the Google profile automatically); it's shown everywhere a person was previously only shown by email — sidebar identity, team list, assignee pickers, comments
- `/settings` lets anyone edit their own name later, including accounts created before this existed

### External contacts & card types
- **Contacts**: workspace-scoped people who can be assigned cards without ever having a Kelbara account — subcontractors, clients, vendors. Managed from the Team page (add/rename/delete, inline editing); a card's assignee dropdown lists team members and contacts in separate groups, and a card is assigned to one or the other, never both (selecting one clears the other server-side)
- **Card types**: previously template-only (Task/Bug/Feature, etc.), now fully manageable in-app from a board's settings page — add, rename, recolor, delete. Shared across every board in the workspace, not per-board, since that's how the underlying data is scoped. Deleting a type in use just clears it off those cards rather than blocking the delete
- **Rendered markdown**: a card's description now renders as real markdown (headings, bold/italic, lists, links, code, GFM tables/strikethrough via `remark-gfm`) instead of plain text; click into it to get the raw markdown back in an editable textarea, blur to re-render
- Verified end-to-end live: created and renamed a contact, assigned a card to it, confirmed it shows correctly on the card preview (dashed avatar), card detail, and backlog table (`(contact)` suffix); created and renamed a card type; wrote markdown with a heading/bold/list and confirmed it renders correctly and round-trips back to raw text in edit mode — zero console errors throughout

### Team & permissions
- Two roles per workspace: **Admin / project manager** and **Team member**. Admins can invite people, change anyone's role, remove members, and delete boards; members can view the team and leave on their own
- Invite by email: an admin sends an invite (email + role), the recipient gets an email with a join link, and can accept it either by logging into an existing account or signing up fresh — a public preview page shows which workspace/role the link is for before requiring login. A workspace is always guaranteed at least one admin (role changes/removals that would leave zero admins are blocked)
- Board deletion is admin-only, behind a confirmation dialog in board settings' "Danger zone"
- Verified end-to-end live against Supabase: invite → accept (as a second real account) → promote to admin → remove, plus the admin-only board-delete flow, all confirmed with zero console errors. Caught and fixed a real Postgres RLS bug along the way: accepting an invite means inserting your own membership row before you're visible to the tenant-isolation SELECT policy that even `RETURNING` needs — same chicken-and-egg class of bug as the original org-bootstrap fix, solved the same way (raw `INSERT` with no `RETURNING`). Also discovered `ON CONFLICT DO NOTHING` doesn't work under RLS for a not-yet-a-member row (Postgres still requires SELECT-policy visibility on the conflict target), so duplicate-accept protection is a plain try/catch on the unique-constraint violation instead

### Epics, automations, activity feed & calendar view
- **Epics**: any card can be a parent of other cards on the same board (loose, Jira-style — no separate "epic" type, a card is an epic just by having children). Card detail panel: pick a parent from a dropdown, or see a "Sub-tasks (X/Y done)" checklist-style list if it has children, with click-through to any of them; card previews show a small progress badge. "Done" is derived from whether a child's current column is marked as the done column, not a separate flag
- **Automations**: board settings → set up "when a card enters column X, notify its assignee" (by email + in-app). MVP scope on purpose — one trigger shape, one action — matching the exact use case this was asked for, not a general rules engine
- **In-app activity feed**: a bell icon (sidebar, desktop and mobile) with an unread badge, polling every 20s; dropdown lists notifications (card assigned, new comment, automation fired), click one to mark it read and jump straight to the card, "mark all read". Written by the same code paths that already send the email notifications, so the two can't drift out of sync
- **Calendar view**: a new view per board (next to Backlog) — a real month grid with cards plotted on their due date, prev/next/today navigation, undated cards listed separately below
- Verified end-to-end live with two real accounts: set a parent/child relationship and confirmed the progress badge and sub-task list; created an automation and moved a card into its trigger column, confirmed the assignee (a different logged-in user) got both the email attempt and the in-app notification, including click-through and mark-read/mark-all-read. Caught and fixed a real bug along the way: notification code makes a real HTTP call to Resend *inside* the same RLS-scoped DB transaction as the mutation that triggered it, and a slow/failing Resend response pushed that transaction past Prisma's 5-second default interactive-transaction timeout, killing the whole mutation (not just the email) — fixed by raising the timeout (`src/server/rls.ts`)

### Boards
- Create a board blank, or from a starter template:
  - **Software** (formerly "IT / Dev") — Backlog, To Do, In Progress, Blocked, In Review, Done; Task/Bug/Feature card types
  - **Construction** — Backlog, Scheduled, In Progress, Blocked/Waiting on Inspection, Punch List, Complete; Task/Punch Item/Inspection card types
- Board list per workspace
- Column management: rename, reorder (up/down), add, delete (blocked if the column still has cards, to avoid silently losing them)

### Kanban board & cards
- Real drag-and-drop (via `@dnd-kit`) — move cards between columns and reorder within a column
- Moving a card into a column marked "blocked" auto-flags it blocked; moving it back out auto-clears that (a manual block set while sitting in a non-blocked column is left alone by moves through other columns)
- Card detail panel (slide-over, Jira/Monday-style — no full page navigation): title, rendered-markdown description, card type, priority, assignee (workspace members or external contacts), due date, location/zone field, parent/sub-tasks, color-coded labels, blocked flag + reason, checklist, comments, attachments
- Inline "+ Add card" per column

### Backlog & filters
- Per-board backlog view: every card on the board as a filterable/sortable table (filter by assignee, priority, label, blocked status; sort by priority/due date/title) — click a row to open the same card detail panel
- **CSV export** of the backlog as currently filtered/sorted, including custom, formula and rollup field values (Epic 14)

### Dashboard
- Per-board open/blocked/overdue counts on the workspace home page

### Live collaboration
- **Real-time sync** (Supabase Realtime): card and column changes made by one person appear for everyone else viewing the same board within seconds, no manual refresh — verified with two simultaneous sessions, both card creation and drag-and-drop moves. Required fixing a real RLS gap: Realtime authenticates via Supabase's native `auth.uid()`, which our custom Postgres-direct RLS bridge didn't recognize until now (`app.current_user_id()` was extended to check both paths, and needed `SECURITY DEFINER` to actually call `auth.uid()`, since `postgres` itself can't delegate schema access it doesn't own on Supabase's platform — see `prisma/rls/001_helper_functions.sql`)
- **Email notifications** (via Resend): assigned a card → email; someone comments on a card you're assigned to → email. Never notifies you of your own actions. Verified end-to-end (mutations succeed, Resend API is called correctly) — actual delivery to arbitrary recipients needs a verified domain in Resend (currently sandboxed to the account owner's own address, a Resend platform restriction, not a bug)
- **Deep links**: a notification email links straight to the specific card (`/boards/[id]?card=[cardId]`), opening its detail panel automatically — not just the board

### Attachments
- Photo/file attachments on cards (Supabase Storage, free tier) — image thumbnails inline, other files as a download link, size shown, uploader shown
- Private bucket, not public URLs: access is enforced by Postgres RLS on `storage.objects` (same tenant-isolation model as every table), files viewed via short-lived (1 hour) signed URLs generated on demand — verified directly: an authenticated user who isn't a member of the org gets "Object not found" trying to sign a URL for another org's file, not just a UI-level block
- 20MB per-file ceiling (Supabase free tier gives 1GB total storage)

### Search
- Command-palette search (⌘K / Ctrl+K, or the Search button in the header) across cards and boards in the current workspace — search-as-you-type (debounced), grouped results, click to jump straight to the card (opens its detail panel) or board
- Caught and fixed a real bug while building this: the card-detail deep-link (`?card=id`) only worked from a fresh page load, not when navigating client-side to a card on a board you're already viewing — a `useState` lazy initializer doesn't re-run on that kind of navigation. Fixed to properly react to the URL changing.

### Design
- Palette and type system inspired by Jira and Monday.com (their actual token colors — Jira's navy `#172B4D`, status reds/greens/purples — not a generic guess), applied consistently across the whole app, not just the landing page
- Public marketing page at `/` with an interactive demo (live toggle between IT/Dev and Construction board vocabulary), responsive, dark-mode aware

### Infrastructure
- Next.js 16 + TypeScript + Tailwind v4, tRPC for typed client-server calls, Prisma + Supabase Postgres, Supabase Auth
- Deployed on Vercel (free tier), database on Supabase (free tier)
- Local dev: seed script for demo data, RLS setup scripts, migration workflow documented in `prisma/rls/README.md` and `ARCHITECTURE.md`

### Roadmap Epics 1–12 (Aug–Nov 2026)
Shipped and verified live; details per epic in `docs/roadmap/`.
- **Card activity log** (Epic 1): the card detail panel shows the card's `AuditLog` history
- **Card front & live board filtering** (Epic 2): due-date badge on card previews; filter the live board, not just the Backlog
- **Blocked-by linked card** (Epic 3): a card can be blocked by another card, not just a free-text reason
- **Swimlanes** (Epic 4): group a board's columns into horizontal bands by assignee, priority, or card type (mobile: in the toolbar's bottom sheet)
- **Multiple assignees** (Epic 5): several members and/or contacts per card
- **Timeline / roadmap view** (Epic 6): cards as duration bars across a date axis
- **Custom fields** (Epic 7), **formula fields** (Epic 9), **rollup fields** (Epic 10): per-card-type fields, computed fields (e.g. Quantity × Unit Cost), and sums across a parent's sub-tasks
- **Progress bars** (Epic 11): per-task and per-board progress
- **Reliability** (Epic 8): Labels-toggle race fixed, Redis rate limiting on signup/login/forgot-password/invite/comment, backup/restore runbook. Error monitoring (Sentry) still pending an account
- **Auth** (Epic 12): password recovery (forgot/reset password); live audit of signup/invite email links still open
- Also: **My Work** view (cards assigned to you across boards), **workspace rename**, **in-app light/dark toggle** in the sidebar, workflow templates

## 🚧 Next up

The agreed "practical features to attract external users" list is done: ~~real-time sync~~ → ~~notifications~~ → ~~file attachments~~ → ~~search~~. Members & invites, contacts, card type management, and rendered markdown are all done too. Nothing left in this tier — remaining work is the borrowed-ideas list and Phase 2/3 below, not started.

## 💡 Ideas borrowed from Jira/Monday, worth considering (not started)

Not a commitment — flagging where a "best of both" idea could genuinely improve the product, since that's what was asked for. Automations, epics, and a second board view are all done now (see above); a timeline/Gantt-style view would be the natural next one if calendar isn't enough.

## 📋 Planned (Phase 2 — after MVP is solid, not started)

- Due-date reminders in the activity feed / email (assignment and comment notifications exist; a due-date reminder needs a scheduled job, not just an event trigger, which the current notification system doesn't have)
- Time tracking (estimated vs. actual)
- Sprint/cycle grouping for the IT template (start/end dates, burndown-lite view)
- Inspection/sign-off workflow for the Construction template (a named approver must sign off before a card reaches "Complete" — the schema already has the columns for this, `Card.approverId`/`approvedAt`, unused until this ships)
- Lightweight wiki module (markdown pages per workspace, opt-in)

## 🔮 Planned (Phase 3 — later)

- AI suggestions: draft a card description from a short note, summarize a long comment thread, suggest priority/labels — always a suggestion the user accepts/edits, never an auto-write, scoped strictly to one workspace's data

---
*Last updated: 2026-12-03. Cross-reference `ARCHITECTURE.md` for how things are built; this file is about what's built.*

