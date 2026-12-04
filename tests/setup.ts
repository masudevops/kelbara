import { assertLocalTargets } from "../scripts/lib/env-profile";

// Integration tests create and delete workspaces, so they must only ever
// run against the Kelbara local Supabase stack — enforced here as well as
// in scripts/kelbara-db.ts, so running `vitest` directly can't bypass it.
// There is deliberately no production override.
if (process.env.KELBARA_ENV !== "test") {
  throw new Error(
    "Integration tests need KELBARA_ENV=test. Run them with `npm run test:integration` (loads .env.test.local).",
  );
}
assertLocalTargets(process.env);
