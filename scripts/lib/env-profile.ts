/// Environment profiles and fail-safes for every database operation.
///
/// Kelbara has exactly one hosted database (Supabase, free tier) and it
/// holds real customer data — so it is production. Everything else runs
/// against the local Supabase stack defined in supabase/config.jsonc.
///
/// Rules enforced here (see docs/runbooks/local-development.md):
/// - Every DB command explicitly loads one named env file. Nothing relies
///   on Next.js / Prisma / Vitest env-file precedence.
/// - `development` and `test` must point every DB URL at the Kelbara local
///   stack (localhost:55322) — never production, never another local
///   project such as Gymly (54322).
/// - `test` can never target production, whatever override is set.
/// - `production` needs an explicit prod command, KELBARA_ALLOW_PROD=1, the
///   expected project ref, and an interactive typed confirmation.
/// - Connection strings and keys are never printed.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { execFileSync } from "node:child_process";
import { parse } from "dotenv";

export const REPO_ROOT = path.resolve(__dirname, "..", "..");

export const LOCAL_DB_PORT = "55322";
export const LOCAL_API_PORT = "55321";
export const LOCAL_DB_CONTAINER = "supabase_db_kelbara";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export type Profile = "development" | "test" | "production";

export const PROFILE_FILES: Record<Profile, string> = {
  development: ".env.development.local",
  test: ".env.test.local",
  production: ".env.local",
};

const DB_URL_KEYS = ["DATABASE_URL", "DIRECT_URL"] as const;

export class EnvGuardError extends Error {}

function fail(message: string): never {
  throw new EnvGuardError(message);
}

export function profileFilePath(profile: Profile): string {
  return path.join(REPO_ROOT, PROFILE_FILES[profile]);
}

export function readEnvFile(file: string): Record<string, string> {
  if (!fs.existsSync(file)) {
    fail(`${path.basename(file)} not found. For local profiles run \`npm run db:local:setup\` first.`);
  }
  return parse(fs.readFileSync(file));
}

/// Host and port only — never the credentials part of a URL.
function hostPort(value: string | undefined, key: string): { host: string; port: string } {
  if (!value) fail(`${key} is not set.`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(`${key} is not a valid URL.`);
  }
  return { host: url.hostname, port: url.port };
}

/// Throws unless every DB URL (and the Supabase API URL, when present)
/// targets the Kelbara local stack.
export function assertLocalTargets(env: Record<string, string | undefined>) {
  for (const key of DB_URL_KEYS) {
    const { host, port } = hostPort(env[key], key);
    if (!LOCAL_HOSTS.has(host)) {
      fail(`${key} does not point at localhost. Refusing to run a local/test operation against a remote database.`);
    }
    if (port !== LOCAL_DB_PORT) {
      fail(
        `${key} points at local port ${port || "(default)"}, not the Kelbara stack's ${LOCAL_DB_PORT}. ` +
          `Refusing — this could be another local project (e.g. Gymly on 54322).`,
      );
    }
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL) {
    const { host, port } = hostPort(env.NEXT_PUBLIC_SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL");
    if (!LOCAL_HOSTS.has(host) || port !== LOCAL_API_PORT) {
      fail(`NEXT_PUBLIC_SUPABASE_URL is not the Kelbara local API (localhost:${LOCAL_API_PORT}).`);
    }
  }
}

/// Destructive local ops (reset, setup) additionally confirm the port is
/// actually published by the Kelbara DB container, not something else.
export function assertKelbaraContainerOwnsPort() {
  let output: string;
  try {
    output = execFileSync("docker", ["port", LOCAL_DB_CONTAINER, "5432/tcp"], { encoding: "utf8" });
  } catch {
    fail(`Docker container ${LOCAL_DB_CONTAINER} is not running. Start the stack with \`npm run db:local:start\`.`);
  }
  if (!output.split("\n").some((line) => line.trim().endsWith(`:${LOCAL_DB_PORT}`))) {
    fail(`${LOCAL_DB_CONTAINER} is not published on port ${LOCAL_DB_PORT}. Refusing.`);
  }
}

/// The local stack must never be linked to a hosted project — a linked
/// project makes some Supabase CLI commands default to remote.
export function assertSupabaseNotLinked() {
  if (fs.existsSync(path.join(REPO_ROOT, "supabase", ".temp", "project-ref"))) {
    fail("supabase/ is linked to a hosted project (supabase/.temp/project-ref exists). Unlink before running local operations.");
  }
}

/// Builds the child-process env for a local profile. Every variable the
/// profile doesn't define but `.env.local` or `.env.example` mentions is
/// set to "" — Next.js never overrides an already-set variable, so a
/// production value (Resend, Redis, cron secret, ...) can't leak in via
/// Next's own `.env.local` loading.
export function buildLocalEnv(profile: Exclude<Profile, "production">): NodeJS.ProcessEnv {
  const file = profileFilePath(profile);
  const vars = readEnvFile(file);
  if (vars.KELBARA_ENV !== profile) {
    fail(`${PROFILE_FILES[profile]} must set KELBARA_ENV="${profile}".`);
  }
  assertLocalTargets(vars);

  const blanks: Record<string, string> = {};
  for (const other of [PROFILE_FILES.production, ".env.example"]) {
    const otherPath = path.join(REPO_ROOT, other);
    if (!fs.existsSync(otherPath)) continue;
    for (const key of Object.keys(parse(fs.readFileSync(otherPath)))) {
      if (!(key in vars)) blanks[key] = "";
    }
  }

  const env: NodeJS.ProcessEnv = { ...process.env, ...blanks, ...vars };
  // Never let a production override reach a local/test process.
  delete env.KELBARA_ALLOW_PROD;
  delete env.KELBARA_PROD_PROJECT_REF;
  return env;
}

/// `<ref>` from either `postgres.<ref>@…pooler.supabase.com` or
/// `db.<ref>.supabase.co`, or `<ref>.supabase.co` for the API URL.
function projectRefFrom(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const userRef = url.username.split(".")[1];
    if (userRef) return userRef;
    const hostMatch = url.hostname.match(/^(?:db\.)?([a-z0-9]{20})\.supabase\.co$/);
    return hostMatch?.[1] ?? null;
  } catch {
    return null;
  }
}

/// The only way to get a production env. Requires KELBARA_ALLOW_PROD=1,
/// KELBARA_PROD_PROJECT_REF matching every URL in .env.local, and the
/// operator typing the ref back at an interactive prompt.
export async function buildProductionEnv(operation: string): Promise<NodeJS.ProcessEnv> {
  if (process.env.KELBARA_ALLOW_PROD !== "1") {
    fail("Production operations require KELBARA_ALLOW_PROD=1.");
  }
  const expectedRef = process.env.KELBARA_PROD_PROJECT_REF;
  if (!expectedRef) {
    fail("Set KELBARA_PROD_PROJECT_REF to the expected Supabase project ref.");
  }

  const vars = readEnvFile(profileFilePath("production"));
  for (const key of [...DB_URL_KEYS, "NEXT_PUBLIC_SUPABASE_URL"] as const) {
    if (!vars[key]) continue;
    const ref = projectRefFrom(vars[key]);
    if (ref !== expectedRef) {
      fail(`${key} in .env.local does not belong to project ${expectedRef}. Refusing.`);
    }
  }
  if (!vars.DIRECT_URL) fail("DIRECT_URL is not set in .env.local.");

  if (!process.stdin.isTTY) {
    fail("Production operations need an interactive terminal for confirmation.");
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    `\n⚠️  PRODUCTION: about to run "${operation}" against Supabase project ${expectedRef}.\n` +
      `Type the project ref to continue: `,
  );
  rl.close();
  if (answer.trim() !== expectedRef) fail("Confirmation did not match. Aborted.");

  const env: NodeJS.ProcessEnv = { ...process.env, ...vars, KELBARA_ENV: "production" };
  // The shared local password must never reach a production operation.
  delete env[LOCAL_APP_USER_PASSWORD_ENV];
  return env;
}

// ---------------------------------------------------------------------------
// State shared by every worktree of this clone (never committed)
// ---------------------------------------------------------------------------

export const LOCAL_APP_USER_PASSWORD_ENV = "RLS_LOCAL_APP_USER_PASSWORD";

/// `<git common dir>/kelbara-local/`: the main checkout's .git directory,
/// which all worktrees share and git never tracks. Holds local-only state
/// that must be identical across worktrees (one local stack serves them all).
export function sharedLocalStateDir(): string {
  let commonDir: string;
  try {
    commonDir = execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    fail("Not inside a git checkout; can't locate the shared local state directory.");
  }
  const dir = path.join(path.resolve(REPO_ROOT, commonDir), "kelbara-local");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/// The local stack's app_user password: generated once per clone, then
/// reused by every worktree, so re-running setup in one worktree never
/// invalidates another's env files. Local stack only; never printed.
export function localAppUserPassword(): string {
  const file = path.join(sharedLocalStateDir(), "app-user-password");
  if (fs.existsSync(file)) {
    const value = fs.readFileSync(file, "utf8").trim();
    if (/^[A-Za-z0-9_-]{24,}$/.test(value)) return value;
  }
  const value = crypto.randomBytes(24).toString("base64url");
  fs.writeFileSync(file, `${value}\n`, { mode: 0o600 });
  return value;
}
