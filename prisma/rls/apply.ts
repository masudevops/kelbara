/// One-time (and idempotent) ops script: creates the app_user role if it
/// doesn't exist, applies 001_helper_functions.sql and 002_policies.sql,
/// then makes sure DATABASE_URL in the selected env file points to a
/// *working* app_user connection. Run via `npm run db:rls` (local stack,
/// RLS_ENV_FILE=.env.development.local) or `npm run db:rls:prod`
/// (RLS_ENV_FILE=.env.local, behind scripts/kelbara-db.ts's production
/// guard). RLS_ENV_FILE is required — there is no default target.
///
/// Never logs the generated password — writes it straight to that file.
///
/// IMPORTANT: this only rotates app_user's password when necessary (role
/// doesn't exist yet, or the existing DATABASE_URL no longer connects).
/// If DATABASE_URL already points to a working app_user connection, this
/// is a no-op on the password — rotating unconditionally on every run
/// invalidates whatever's currently deployed (e.g. on Vercel, which has
/// its own separate copy of DATABASE_URL that this script can't reach),
/// breaking production the moment a rotation succeeds locally but isn't
/// copied over everywhere else in time.
///
/// Local mode: when scripts/kelbara-db.ts passes RLS_LOCAL_APP_USER_PASSWORD
/// (the per-clone password shared by every worktree), app_user gets exactly
/// that password instead of a random one, so setup in one worktree never
/// breaks another's env files. Local mode only runs against a local env
/// file whose URLs all point at the Kelbara stack (localhost:55322 / 55321);
/// anything else is refused before the role is touched.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Client } from "pg";
import { parse } from "dotenv";
import {
  assertLocalTargets,
  LOCAL_APP_USER_PASSWORD_ENV,
} from "../../scripts/lib/env-profile";

const REPO_ROOT = path.join(__dirname, "..", "..");
const ALLOWED_ENV_FILES = [
  ".env.local",
  ".env.development.local",
  ".env.test.local",
];

function resolveEnvPath(): string {
  const selected = process.env.RLS_ENV_FILE;
  if (!selected) {
    throw new Error(
      `RLS_ENV_FILE is not set. Choose one of: ${ALLOWED_ENV_FILES.join(", ")}.`,
    );
  }
  if (!ALLOWED_ENV_FILES.includes(selected)) {
    throw new Error(
      `RLS_ENV_FILE must be one of: ${ALLOWED_ENV_FILES.join(", ")}.`,
    );
  }
  const envPath = path.join(REPO_ROOT, selected);
  if (!fs.existsSync(envPath)) {
    throw new Error(`${selected} does not exist.`);
  }
  return envPath;
}
const RLS_DIR = __dirname;
const LOCAL_ENV_FILES = [".env.development.local", ".env.test.local"];

function readEnvVar(content: string, key: string): string | undefined {
  const match = content.match(new RegExp(`^${key}="([^"]*)"$`, "m"));
  return match?.[1];
}

function writeEnvVar(content: string, key: string, value: string): string {
  const line = `${key}="${value}"`;
  if (new RegExp(`^${key}=".*"$`, "m").test(content)) {
    return content.replace(new RegExp(`^${key}=".*"$`, "m"), line);
  }
  return `${content.trimEnd()}\n${line}\n`;
}

async function canConnect(connectionString: string): Promise<boolean> {
  const client = new Client({ connectionString });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const ENV_PATH = resolveEnvPath();
  const envFileName = path.basename(ENV_PATH);
  const directUrl = process.env.DIRECT_URL;
  if (!directUrl) throw new Error("DIRECT_URL is not set");

  const envContent = fs.readFileSync(ENV_PATH, "utf8");
  // The admin connection (DIRECT_URL, from the process env) and the file
  // this script may rewrite must describe the same database.
  // dotenv's parser (not readEnvVar) so quoting style in the file doesn't matter.
  if (parse(envContent).DIRECT_URL !== directUrl) {
    throw new Error(
      `DIRECT_URL in the environment doesn't match ${envFileName}. Refusing.`,
    );
  }
  const currentDatabaseUrl = readEnvVar(envContent, "DATABASE_URL");
  if (!currentDatabaseUrl)
    throw new Error(`DATABASE_URL not found in ${envFileName}`);

  const sharedLocalPassword = process.env[LOCAL_APP_USER_PASSWORD_ENV];
  if (sharedLocalPassword) {
    if (!LOCAL_ENV_FILES.includes(envFileName)) {
      throw new Error(
        `${LOCAL_APP_USER_PASSWORD_ENV} is only valid with a local env file. Refusing.`,
      );
    }
    if (!["development", "test"].includes(process.env.KELBARA_ENV ?? "")) {
      throw new Error(
        `${LOCAL_APP_USER_PASSWORD_ENV} requires KELBARA_ENV=development or test. Refusing.`,
      );
    }
    // Throws (without echoing values) unless every URL is the Kelbara local stack.
    assertLocalTargets(parse(envContent));
    if (!/^[A-Za-z0-9_-]{24,}$/.test(sharedLocalPassword)) {
      throw new Error(
        `${LOCAL_APP_USER_PASSWORD_ENV} has an unexpected format. Refusing.`,
      );
    }
  }

  const parsed = new URL(currentDatabaseUrl);
  const poolerHost = parsed.hostname;
  const poolerPort = parsed.port;
  // Hosted Supabase connects through the pooler as "<role>.<project-ref>";
  // the local stack connects straight to Postgres as plain "<role>".
  const viaPooler = parsed.username.includes(".");
  const currentlyPointsAtAppUser = viaPooler
    ? parsed.username.startsWith("app_user.")
    : parsed.username === "app_user";
  const projectRef = parsed.username.split(".")[1]; // same "<role>.<project-ref>" convention either way

  const admin = new Client({ connectionString: directUrl });
  await admin.connect();

  try {
    const { rows } = await admin.query(
      "select 1 from pg_roles where rolname = 'app_user'",
    );
    const roleExists = rows.length > 0;

    let needsNewPassword = !roleExists;
    if (sharedLocalPassword) {
      // Local: converge on the shared password. No-op when it already works.
      const sharedUrl = `postgresql://app_user:${sharedLocalPassword}@${poolerHost}:${poolerPort}/postgres`;
      needsNewPassword =
        !roleExists ||
        !(await canConnect(sharedUrl)) ||
        currentDatabaseUrl !== sharedUrl;
      if (roleExists && !needsNewPassword) {
        console.log(
          "app_user already uses the shared local password — nothing to change.",
        );
      }
    } else if (roleExists && currentlyPointsAtAppUser) {
      const stillWorks = await canConnect(currentDatabaseUrl);
      if (!stillWorks) {
        console.log(
          "app_user role exists but the current DATABASE_URL no longer connects — rotating.",
        );
        needsNewPassword = true;
      } else {
        console.log(
          "app_user role exists and DATABASE_URL already works — leaving its password alone.",
        );
      }
    } else if (roleExists) {
      // Role exists but DATABASE_URL isn't pointed at it yet (still the
      // superuser) — need a password to switch over, but this doesn't
      // invalidate anything currently deployed since nothing points at
      // app_user yet.
      needsNewPassword = true;
    }

    let appUserPassword: string | null = null;

    if (needsNewPassword) {
      appUserPassword =
        sharedLocalPassword ?? crypto.randomBytes(24).toString("base64url");
      if (!roleExists) {
        await admin.query(
          `create role app_user with login password '${appUserPassword}'`,
        );
        await admin.query("grant usage on schema public to app_user");
        await admin.query(
          "grant select, insert, update, delete on all tables in schema public to app_user",
        );
        await admin.query(
          "alter default privileges in schema public grant select, insert, update, delete on tables to app_user",
        );
        console.log("Created app_user role and granted table privileges.");
      } else {
        await admin.query(
          `alter role app_user with password '${appUserPassword}'`,
        );
        console.log("Rotated app_user's password.");
      }
    }

    // One transaction for every policy file: older files (002, 006, 008,
    // 009) recreate workspace-wide policies that 013 later narrows, so a
    // partial run must never be left in place (board-level access, S3/M8).
    await admin.query("begin");
    try {
      for (const file of [
        "001_helper_functions.sql",
        "002_policies.sql",
        "003_realtime.sql",
        "004_storage.sql",
        "005_invite_lookup.sql",
        "006_epics_notifications_automations.sql",
        "007_workflow_templates.sql",
        "008_card_assignees.sql",
        "009_custom_fields.sql",
        "010_invite_lookup_by_email.sql",
        // 013 before 011/012: they call app.board_readable_by().
        "013_board_access.sql",
        "011_due_reminders.sql",
        "012_automation_runs.sql",
        "014_storage_board_access.sql",
      "015_membership_admin_updates.sql",
        "016_card_dependencies.sql",
        "017_workstreams.sql",
        "018_board_prefix_suggestion.sql",
      ]) {
        const sql = fs.readFileSync(path.join(RLS_DIR, file), "utf8");
        await admin.query(sql);
        console.log(`Applied ${file}`);
      }

      // Must run after 001 (which creates the app schema). EXECUTE on a
      // function isn't enough on its own — Postgres also requires USAGE on
      // the schema the function lives in, granted separately. Idempotent,
      // so safe to re-run unconditionally.
      await admin.query("grant usage on schema app to app_user");
      await admin.query("commit");
      console.log(
        "Granted USAGE on schema app to app_user (all policy files committed together).",
      );
    } catch (err) {
      await admin.query("rollback").catch(() => {});
      throw err;
    }

    if (!appUserPassword) {
      return; // DATABASE_URL already correct and working — nothing more to do.
    }

    const candidateUrl = viaPooler
      ? `postgresql://app_user.${projectRef}:${appUserPassword}@${poolerHost}:${poolerPort}/postgres?pgbouncer=true`
      : `postgresql://app_user:${appUserPassword}@${poolerHost}:${poolerPort}/postgres`;

    if (await canConnect(candidateUrl)) {
      const updated = writeEnvVar(envContent, "DATABASE_URL", candidateUrl);
      fs.writeFileSync(ENV_PATH, updated);
      console.log(
        `app_user connects successfully — DATABASE_URL in ${envFileName} now points to app_user. ` +
          "If DATABASE_URL is also set anywhere else (e.g. Vercel), update it there too with the same value now, " +
          "or RLS will start rejecting that deployment's connection.",
      );
    } else {
      console.log(
        "app_user was created/rotated, but the connection test failed. DATABASE_URL was left unchanged " +
          `in ${envFileName}. If it was already pointing at app_user, IT IS NOW BROKEN — re-run this script to retry.`,
      );
    }
  } finally {
    await admin.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
