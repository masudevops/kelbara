# Kelbara

Multi-tenant Kanban project management for small teams — one engine with Software and Construction templates. Live at [kelbara.com](https://kelbara.com).

- **What's built:** [`FEATURES.md`](./FEATURES.md)
- **How it's built:** [`ARCHITECTURE.md`](./ARCHITECTURE.md), [`docs/architecture/`](./docs/architecture/)
- **Roadmap:** [`docs/roadmap/`](./docs/roadmap/)

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · tRPC 11 + React Query · Prisma 6 (pinned) on Supabase Postgres with Row-Level Security · Supabase Auth, Storage & Realtime · Resend · Redis rate limiting · Vitest. Hosted on Vercel + Supabase.

## Local setup

```bash
npm ci
cp .env.example .env.local   # fill in values; see comments in the file
npm run dev                  # http://localhost:3000
```

Database setup (migrations, RLS policies, seed data) is documented in [`prisma/rls/README.md`](./prisma/rls/README.md) and `ARCHITECTURE.md`. Those `db:*` scripts run against whatever database `.env.local` points at.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` | `prisma generate` + production build |
| `npm run lint` | ESLint |
| `npm test` | Vitest integration tests against the real DB in `.env.local` (see [`tests/README.md`](./tests/README.md)) |
| `npm run db:migrate` / `db:rls` / `db:seed` | Apply migrations / RLS policies / seed data |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, build, and a production-dependency audit on every PR. It does not run the DB-backed test suite.
