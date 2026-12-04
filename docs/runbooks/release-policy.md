# Release policy (standing authorization)

Effective 2026-12-04, set by the project owner. It applies to every agent
(Claude Code, Codex) and person working on the Kelbara enhancement
roadmap (`docs/KELBARA_ENHANCEMENT_ROADMAP.md`, the single source of
truth). It supersedes earlier per-step approval requirements for
routine work.

## Authorized without asking

Within the approved roadmap:

- Planning, feature branches and worktrees, implementation, bug and
  regression fixes, documentation.
- Commits, pushing branches, creating, updating and merging pull requests
  once the release gates pass.
- Deploying through the existing Vercel CI/CD (merge to `main`).
- Local database migrations, RLS and seed on the isolated local stack;
  automated tests.
- Backward-compatible, non-destructive production migrations, and
  approved RLS / SQL-function updates, under the production
  database rules below.

## Release gates (before any merge or deploy)

Typecheck, lint (no new errors), production build, unit tests,
integration tests on the local stack, GitHub CI, Vercel preview, browser
validation where relevant. No known critical/high release blockers.
Database compatibility verified, production data preserved,
authorization and tenant isolation maintained.

Never bypass failing CI or branch protection. Never force-push shared
branches. Never commit credentials, env files or unrelated local changes.

## Production database operations

Allowed when all of these hold: validated locally; data preserved; a
**verified recoverable backup**; target project verified; migration
ordering compatible with the deployed app (migrate before code that
depends on it); rollback or forward-recovery documented; existing guards
used (`scripts/kelbara-db.ts` `prod …`); post-migration validation done.

- Prefer narrowly scoped, version-controlled SQL (`db:sql:prod` with
  named files) over broad re-application.
- Never reset production, run integration tests against it, or
  auto-modify existing workspace templates or board configurations.
- Stay on the Supabase free plan; no new infrastructure costs.
- The guarded production commands need an interactive terminal (typed
  project-ref confirmation), so an operator runs them. Agents prepare,
  validate and document the exact commands.

## After every production deployment

Vercel status; app loads; auth; workspace and board navigation; task
create and edit; the new functionality; errors and logs; DB
compatibility. Use non-destructive smoke tests and designated test data
only, never real 5Spice business tasks. If something fails, fix it within
scope. Stop if recovery needs something destructive or architectural.

## Still requires the owner's explicit approval

Destructive or irreversible production migrations; deleting real
production data; production operations without a verified backup;
significant architectural changes; anything weakening security or
tenant isolation; major auth/authz redesign beyond scope; protected
files outside the roadmap or release needs; paid services; breaking
changes for existing customers; significant scope expansion; unresolved
critical/high release blockers.

## Workflow and reporting

Per feature: review existing code, plan, implement, test, fix, browser
check, update the roadmap, commit, push, PR, CI + preview, review, merge,
deploy, production smoke test, record the release, next item.

Each milestone report covers: features, bugs fixed, tests, PR links,
commits, migration status, deploy status, production verification,
limitations, remaining work, next item.
