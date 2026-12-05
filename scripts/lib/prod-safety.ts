/// Safety checks for production database operations (scripts/kelbara-db.ts
/// `prod …`). Pure helpers are unit-tested in tests/unit/prod-safety.test.ts.
/// Nothing here prints connection strings or credentials.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { Client } from "pg";
import { REPO_ROOT, EnvGuardError } from "./env-profile";

export const BACKUP_ROOT = path.join(os.homedir(), "kelbara-backups");
export const BACKUP_MAX_AGE_MINUTES = 120;
const MIGRATIONS_DIR = path.join(REPO_ROOT, "prisma", "migrations");

// ---------------------------------------------------------------------------
// SQL inspection (pure)
// ---------------------------------------------------------------------------

/// Removes `-- …` line comments and `/* … */` block comments outside of
/// quoted strings and dollar-quoted bodies.
export function stripSqlComments(sql: string): string {
  return splitSqlStatements(sql).join(";\n");
}

/// Splits SQL into top-level statements, respecting '…' strings, "…"
/// identifiers and $tag$…$tag$ bodies, and dropping comments. Returns
/// trimmed, non-empty statements without the trailing semicolon.
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === "-" && next === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === quote && sql[j + 1] === quote) j += 2;
        else if (sql[j] === quote) break;
        else j++;
      }
      current += sql.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        const stop = end === -1 ? sql.length : end + tag.length;
        current += sql.slice(i, stop);
        i = stop;
        continue;
      }
    }
    if (ch === ";") {
      if (current.trim()) statements.push(current.trim());
      current = "";
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

/// The statement with dollar-quoted bodies and string literals blanked,
/// so keywords inside a function body don't count as top-level DDL.
function outerText(statement: string): string {
  return statement
    .replace(/\$[A-Za-z_]*\$[\s\S]*?\$[A-Za-z_]*\$/g, "$$")
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    // Foreign-key referential actions describe future behaviour, not a
    // change made by this migration.
    .replace(/\bON\s+(DELETE|UPDATE)\s+(CASCADE|SET\s+NULL|SET\s+DEFAULT|RESTRICT|NO\s+ACTION)\b/gi, "");
}

const DESTRUCTIVE = /\b(DROP|DELETE|TRUNCATE|UPDATE|RENAME|REVOKE)\b|\bALTER\s+COLUMN\b[\s\S]*\bTYPE\b/i;

/// Throws unless every top-level statement of a migration is additive
/// (no DROP / DELETE / TRUNCATE / UPDATE / RENAME / REVOKE / type change).
export function assertNonDestructiveMigration(name: string, sql: string) {
  for (const statement of splitSqlStatements(sql)) {
    // A trigger definition is additive; its event list ("INSERT OR UPDATE
    // OF …") isn't an UPDATE. Trigger function bodies are reviewed with the
    // migration like any other function body.
    if (/^create\s+(or\s+replace\s+)?trigger\b/i.test(statement)) continue;
    const match = DESTRUCTIVE.exec(outerText(statement));
    if (match) {
      throw new EnvGuardError(
        `Migration ${name} contains a potentially destructive statement (${match[0].toUpperCase()}). ` +
          "That needs the owner's explicit approval and the interactive path.",
      );
    }
  }
}

/// Statement kinds allowed in a non-interactive RLS/SQL-function
/// deployment: function (re)definitions, execute grants, RLS enablement,
/// and policy re-creation (drop-if-exists immediately followed by a
/// create of the same policy on the same table).
export function assertApprovedRlsSql(name: string, sql: string) {
  const statements = splitSqlStatements(sql).map((s) => s.replace(/\s+/g, " "));
  for (let i = 0; i < statements.length; i++) {
    const s = statements[i];
    if (/^create or replace function [a-z_]+\.[a-z_]+\s*\(/i.test(s)) continue;
    if (/^(grant|revoke) execute on function [a-z_]+\.[a-z_]+\([a-z, ]*\) (to|from) [a-z_]+(, [a-z_]+)*$/i.test(s)) continue;
    if (/^alter table [a-z_]+ enable row level security$/i.test(s)) continue;
    if (/^create or replace trigger [a-z_]+ before (insert|update)[a-z_, ]*( or (insert|update)[a-z_, ]*)? on [a-z_]+ for each row execute function [a-z_]+\.[a-z_]+\(\)$/i.test(s)) continue;
    const drop = /^drop policy if exists ("[^"]+"|[a-z_]+) on ((?:[a-z_]+\.)?[a-z_]+)$/i.exec(s);
    if (drop) {
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const create = new RegExp(`^create policy ${esc(drop[1])} on ${esc(drop[2])}\\b`, "i");
      if (create.test(statements[i + 1] ?? "")) {
        i++;
        continue;
      }
    }
    throw new EnvGuardError(`${name}: statement not allowed in a non-interactive deployment: "${s.slice(0, 80)}…"`);
  }
}

// ---------------------------------------------------------------------------
// Migrations: drift and pending
// ---------------------------------------------------------------------------

export function localMigrations(): { name: string; checksum: string; sql: string }[] {
  return fs
    .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, d.name, "migration.sql"), "utf8");
      return { name: d.name, checksum: crypto.createHash("sha256").update(sql).digest("hex"), sql };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/// Compares the target's _prisma_migrations with the repo. Throws on any
/// drift (unknown, failed, rolled back or modified migrations). Returns
/// the local migrations not yet applied, in order.
export async function pendingMigrations(directUrl: string) {
  const client = new Client({ connectionString: directUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{
      migration_name: string;
      checksum: string;
      finished_at: Date | null;
      rolled_back_at: Date | null;
    }>("select migration_name, checksum, finished_at, rolled_back_at from _prisma_migrations order by started_at");
    const local = localMigrations();
    const byName = new Map(local.map((m) => [m.name, m]));
    const applied = new Set<string>();
    for (const row of rows) {
      if (row.rolled_back_at) continue;
      if (!row.finished_at) throw new EnvGuardError(`Migration ${row.migration_name} is marked failed on the target. Stopping.`);
      const mine = byName.get(row.migration_name);
      if (!mine) throw new EnvGuardError(`Schema drift: ${row.migration_name} is applied on the target but not in this checkout.`);
      if (mine.checksum !== row.checksum) throw new EnvGuardError(`Schema drift: ${row.migration_name} differs from the applied version.`);
      applied.add(row.migration_name);
    }
    return local.filter((m) => !applied.has(m.name));
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------------------
// Backups and the operations log
// ---------------------------------------------------------------------------

type Manifest = { createdAt: string; label: string; projectRef?: string; verified: boolean; totalRows: number };

/// The newest verified, restore-tested backup of `projectRef`, if it is
/// recent enough to count as the backup for an operation starting now.
export function recentVerifiedBackup(
  projectRef: string,
  now = Date.now(),
  root = BACKUP_ROOT,
): { dir: string; manifest: Manifest } | null {
  if (!fs.existsSync(root)) return null;
  const candidates = fs
    .readdirSync(root)
    .filter((d) => d.startsWith("production-"))
    .sort()
    .reverse();
  for (const dir of candidates) {
    const file = path.join(root, dir, "manifest.json");
    if (!fs.existsSync(file)) continue;
    let manifest: Manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(file, "utf8")) as Manifest;
    } catch {
      continue;
    }
    if (!manifest.verified || manifest.projectRef !== projectRef) continue;
    const ageMinutes = (now - Date.parse(manifest.createdAt)) / 60000;
    if (ageMinutes >= 0 && ageMinutes <= BACKUP_MAX_AGE_MINUTES) return { dir: path.join(root, dir), manifest };
    return null; // newest verified one is too old
  }
  return null;
}

export function requireRecentVerifiedBackup(projectRef: string) {
  const backup = recentVerifiedBackup(projectRef);
  if (!backup) {
    throw new EnvGuardError(
      `No verified, restore-tested backup of ${projectRef} from the last ${BACKUP_MAX_AGE_MINUTES} minutes. ` +
        "Run `db:backup:prod` first.",
    );
  }
  console.log(`  backup: ${path.basename(backup.dir)} (verified, ${backup.manifest.totalRows} rows)`);
  return backup;
}

/// Append-only JSON-lines log of production operations (no credentials).
export function logOperation(entry: Record<string, unknown>) {
  fs.mkdirSync(BACKUP_ROOT, { recursive: true, mode: 0o700 });
  const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
  fs.appendFileSync(path.join(BACKUP_ROOT, "prod-operations.log"), `${line}\n`, { mode: 0o600 });
}

// ---------------------------------------------------------------------------
// Reviewed SQL backfills (checksum-bound approvals)
// ---------------------------------------------------------------------------

const BACKFILLS_DIR = path.join(REPO_ROOT, "prisma", "backfills");

/// Backfills that may run non-interactively. Approval is additionally bound
/// to the files' checksum, so an edited backfill needs a new approval.
export const NONINTERACTIVE_SQL_BACKFILLS = new Set([
  "2026-12-board-ids",
  "2026-12-task-keys",
  "2026-12-card-owners",
  "2026-12-blocked-by-dependencies",
]);

/// Backfills that only call reviewed helper functions: the exact statements.
const FUNCTION_BACKFILLS: Record<string, string[]> = {
  "2026-12-task-keys": ["select public.kelbara_assign_board_prefixes()", "select public.kelbara_number_existing_cards()"],
  "2026-12-card-owners": ["select public.kelbara_backfill_card_owners()"],
  "2026-12-blocked-by-dependencies": ["select public.kelbara_backfill_blocked_by_dependencies()"],
};

/// Each reviewed backfill's allowed statement shape.
export function assertBackfillShape(name: string, sql: string) {
  const allowed = FUNCTION_BACKFILLS[name];
  if (allowed) {
    const statements = splitSqlStatements(sql).map((x) => x.replace(/\s+/g, " ").toLowerCase());
    if (statements.length !== allowed.length || statements.some((x, i) => x !== allowed[i])) {
      throw new EnvGuardError(`Backfill ${name} differs from the reviewed statements.`);
    }
    return;
  }
  assertBoardIdOnlyBackfill(sql);
}

export function loadSqlBackfill(name: string) {
  if (!/^[0-9]{4}-[0-9]{2}-[a-z0-9-]+$/.test(name)) throw new EnvGuardError(`Not a backfill name: ${name}`);
  const sqlPath = path.join(BACKFILLS_DIR, `${name}.sql`);
  const checkPath = path.join(BACKFILLS_DIR, `${name}.check.sql`);
  if (!fs.existsSync(sqlPath) || !fs.existsSync(checkPath)) {
    throw new EnvGuardError(`Backfill ${name} needs prisma/backfills/${name}.sql and ${name}.check.sql`);
  }
  const sql = fs.readFileSync(sqlPath, "utf8");
  const checks = fs.readFileSync(checkPath, "utf8");
  const checksum = crypto.createHash("sha256").update(sql).update("\0").update(checks).digest("hex").slice(0, 12);
  return { sql, checks: parseChecks(checks), checksum };
}

/// `-- pre: label` / `-- post: label` followed by one query returning a count.
export function parseChecks(text: string): { phase: "pre" | "post"; label: string; query: string }[] {
  const out: { phase: "pre" | "post"; label: string; query: string }[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^--\s*(pre|post):\s*(.+)$/.exec(lines[i]);
    if (!m) continue;
    const query = lines[i + 1]?.trim();
    if (!query || !/^select count\(\*\)/i.test(query)) throw new EnvGuardError(`Check "${m[2]}" must be one "select count(*)" line.`);
    out.push({ phase: m[1] as "pre" | "post", label: m[2].trim(), query: query.replace(/;$/, "") });
  }
  return out;
}

/// Only `UPDATE <table> [alias] SET board_id = … WHERE … board_id IS NULL`:
/// fills one derived column, never overwrites a value, never deletes.
export function assertBoardIdOnlyBackfill(sql: string) {
  for (const s of splitSqlStatements(sql).map((x) => x.replace(/\s+/g, " "))) {
    const ok =
      /^update [a-z_]+ [a-z_]+ set board_id = [a-z_]+\.board_id from [a-z_]+ [a-z_]+ where .*\b[a-z_]+\.board_id is null$/i.test(s) &&
      !/,\s*[a-z_]+\s*=/i.test(s.split(" from ")[0]);
    if (!ok) throw new EnvGuardError(`Backfill statement outside the reviewed shape: "${s.slice(0, 90)}…"`);
  }
}

/// Runs the checks for one phase; returns the failures.
export async function runChecks(client: Client, checks: ReturnType<typeof parseChecks>, phase: "pre" | "post") {
  const failures: string[] = [];
  for (const c of checks.filter((x) => x.phase === phase)) {
    const { rows } = await client.query<{ count: string }>(c.query);
    const n = Number(rows[0]?.count ?? 0);
    if (n !== 0) failures.push(`${c.label}: ${n}`);
  }
  return failures;
}
