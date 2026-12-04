# Kelbara

Multi-tenant Kanban project management for small teams — one engine with Software and Construction templates. Live at [kelbara.com](https://kelbara.com).

- **What's built:** [`FEATURES.md`](./FEATURES.md)
- **How it's built:** [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/architecture/`](./docs/architecture/)
- **Roadmap:** [`docs/roadmap/`](./docs/roadmap/)

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · tRPC 11 + React Query · Prisma 6 (pinned) on Supabase Postgres with Row-Level Security · Supabase Auth, Storage & Realtime · Resend · Redis rate limiting · Vitest. Hosted on Vercel + Supabase.

## Local setup

Development and tests run against a **local Supabase stack in Docker**. The
hosted database is production and is never touched by local tooling. Full
guide: [`docs/runbooks/local-development.md`](./docs/runbooks/local-development.md).

```bash
npm ci
npm run db:local:start    # Supabase (ports 553xx) + Redis, via Docker
npm run db:local:setup    # local env files, migrations, RLS, synthetic seed
npm run dev               # http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on the local stack |
| `npm run build` | `prisma generate` + production build |
| `npm run lint` | ESLint |
| `npm run test:unit` | Unit tests, no database needed |
| `npm run test:integration` | tRPC → RLS → Postgres tests against the **local** stack (see [`tests/README.md`](./tests/README.md)) |
| `npm run db:local:start` / `stop` / `setup` / `reset` | Manage the local stack |
| `npm run db:migrate` / `db:rls` / `db:seed` | Migrations / RLS / seed on the **local** DB |
| `npm run db:*:prod` | Guarded production operations (see the runbook). Owner approval only |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, build, and a production-dependency audit on every PR. It does not run the DB-backed test suite.
