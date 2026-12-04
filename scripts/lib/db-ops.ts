/// Backup and narrow SQL deployment, shared by the local and guarded
/// production commands in scripts/kelbara-db.ts. Connection strings are
/// never printed: CLI output is redacted before it's shown.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { REPO_ROOT, EnvGuardError } from "./env-profile";

const RLS_DIR = path.join(REPO_ROOT, "prisma", "rls");
const VERIFY_CONTAINER = "kelbara_backup_verify";

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join("<redacted-url>") : text;
}

function supabaseBin(): string {
  return path.join(REPO_ROOT, "node_modules", ".bin", "supabase");
}

function sh(command: string, args: string[], opts: { input?: string; redactValue?: string } = {}) {
  const result = spawnSync(command, args, { cwd: REPO_ROOT, encoding: "utf8", input: opts.input, maxBuffer: 1 << 30 });
  const out = redact(`${result.stdout ?? ""}${result.stderr ?? ""}`, opts.redactValue ?? "");
  return { ok: result.status === 0, out };
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

/// Rows per table ("schema.table"), as written in a `--use-copy` dump.
export function countRowsInDataDump(sql: string): Map<string, number> {
  const counts = new Map<string, number>();
  const lines = sql.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^COPY "([^"]+)"\."([^"]+)"/.exec(lines[i]);
    if (!m) continue;
    let n = 0;
    while (++i < lines.length && lines[i] !== "\\.") n++;
    counts.set(`${m[1]}.${m[2]}`, n);
  }
  return counts;
}

/// The data dump minus every COPY block outside `public`. Supabase-managed
/// schemas (auth, storage) follow the platform's own migrations, which a
/// plain Postgres image doesn't have, so the restore check covers the
/// app's data; auth users and storage objects are checked by row count.
function publicDataOnly(sql: string): string {
  const out: string[] = [];
  const lines = sql.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^COPY "([^"]+)"\./.exec(lines[i]);
    if (m && m[1] !== "public") {
      while (++i < lines.length && lines[i] !== "\\.");
      continue;
    }
    if (/^SELECT pg_catalog\.setval\('"(?!public)/.test(lines[i])) continue;
    out.push(lines[i]);
  }
  return out.join("\n");
}

/// Tables whose rows must all be in the backup: every public table, plus
/// the platform tables recovery depends on (logins, attachment files).
const PLATFORM_TABLES = ["auth.users", "auth.identities", "storage.objects"];

export async function liveTableCounts(directUrl: string): Promise<Map<string, number>> {
  const client = new Client({ connectionString: directUrl });
  await client.connect();
  try {
    const { rows: tables } = await client.query<{ name: string }>(
      `select table_schema || '.' || table_name as name from information_schema.tables
        where table_type = 'BASE TABLE'
          and (table_schema = 'public' or table_schema || '.' || table_name = any($1))
        order by 1`,
      [PLATFORM_TABLES],
    );
    const counts = new Map<string, number>();
    for (const { name } of tables) {
      const [schema, table] = name.split(".");
      const { rows } = await client.query<{ n: string }>(`select count(*)::text as n from "${schema}"."${table}"`);
      counts.set(name, Number(rows[0].n));
    }
    return counts;
  } finally {
    await client.end();
  }
}

/// Restores the dump into a throwaway container (same Postgres image as
/// the local stack, no published ports) and checks the row counts there.
/// The container and its data are removed afterwards, pass or fail.
function verifyRestore(dir: string, expected: Map<string, number>): string[] {
  const image = sh("docker", ["inspect", "supabase_db_kelbara", "--format", "{{.Config.Image}}"]).out.trim();
  if (!image) return ["restore check skipped: start the local stack so its Postgres image is available"];
  sh("docker", ["rm", "-f", VERIFY_CONTAINER]);
  const started = sh("docker", ["run", "-d", "--rm", "--name", VERIFY_CONTAINER, "-e", "POSTGRES_PASSWORD=verify-only", image]);
  if (!started.ok) return [`restore check could not start a container: ${started.out.trim().slice(0, 200)}`];
  try {
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) {
      ready = sh("docker", ["exec", VERIFY_CONTAINER, "pg_isready", "-U", "postgres", "-h", "127.0.0.1"]).ok;
      if (!ready) spawnSync("sleep", ["1"]);
    }
    if (!ready) return ["restore check: container never became ready"];
    spawnSync("sleep", ["5"]); // let the image's init scripts finish
    const psql = (file: string, extra: string[] = []) =>
      sh("docker", ["exec", "-i", VERIFY_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-q", ...extra], {
        input: fs.readFileSync(path.join(dir, file), "utf8"),
      });
    psql("roles.sql"); // existing platform roles may already exist; that's fine
    const schema = psql("schema.sql", ["-v", "ON_ERROR_STOP=1"]);
    if (!schema.ok) return [`restore check: schema.sql failed: ${schema.out.trim().split("\n").slice(-3).join(" | ")}`];
    const data = sh(
      "docker",
      ["exec", "-i", VERIFY_CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-q", "-v", "ON_ERROR_STOP=1"],
      { input: `SET session_replication_role = replica;\n${publicDataOnly(fs.readFileSync(path.join(dir, "data.sql"), "utf8"))}` },
    );
    if (!data.ok) return [`restore check: data.sql failed: ${data.out.trim().split("\n").slice(-3).join(" | ")}`];
    const problems: string[] = [];
    for (const [table, n] of expected) {
      if (!table.startsWith("public.")) continue;
      const got = sh("docker", [
        "exec",
        VERIFY_CONTAINER,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "-tAc",
        `select count(*) from public."${table.slice("public.".length)}"`,
      ]).out.trim();
      if (Number(got) !== n) problems.push(`restored ${table}: ${got} rows, expected ${n}`);
    }
    return problems;
  } finally {
    sh("docker", ["rm", "-f", VERIFY_CONTAINER]);
  }
}

export const BACKUPS_TO_KEEP = 5;

/// Retention: keeps the newest BACKUPS_TO_KEEP verified backups for a
/// label and removes older ones, plus every failed attempt (which by
/// then holds only its manifest). Returns the removed directory names.
export function pruneBackups(root: string, label: string, keep = BACKUPS_TO_KEEP): string[] {
  const dirs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.startsWith(`${label}-`))
    .map((d) => d.name)
    .sort()
    .reverse();
  const removed: string[] = [];
  let kept = 0;
  for (const name of dirs) {
    let verified = false;
    try {
      verified = JSON.parse(fs.readFileSync(path.join(root, name, "manifest.json"), "utf8")).verified === true;
    } catch {
      verified = false;
    }
    if (verified && kept < keep) {
      kept++;
      continue;
    }
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
    removed.push(name);
  }
  return removed;
}

/// The data dump is one consistent snapshot taken at some moment between
/// the "before" and "after" live counts, so on a database in use each
/// table's dumped row count must lie within [before, after] (either order:
/// rows can be added or removed meanwhile). Returns the problems found.
export function checkDumpWithinWindow(
  before: Map<string, number>,
  after: Map<string, number>,
  dumped: Map<string, number>,
): string[] {
  const problems: string[] = [];
  for (const [table, b] of before) {
    const a = after.get(table) ?? b;
    const d = dumped.get(table) ?? 0;
    if (d < Math.min(a, b) || d > Math.max(a, b)) {
      problems.push(`${table}: ${d} rows dumped, live was ${b} before and ${a} after the dump`);
    }
  }
  return problems;
}

/// Dumps roles, schema and data (COPY format) to
/// ~/kelbara-backups/<label>-<timestamp>/ (mode 700/600, outside the
/// repo), then verifies: every public table is in the schema, each table's
/// dumped row count is consistent with the live counts taken just before
/// and after the data dump (checkDumpWithinWindow), and a restore into a
/// throwaway container reproduces the dumped counts. Throws if any check
/// fails.
export async function backupDatabase(params: { label: string; directUrl: string; remote: boolean; projectRef?: string }) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(os.homedir(), "kelbara-backups", `${params.label}-${stamp}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = params.remote ? [`--remote=${params.directUrl}`] : [];

  let before = new Map<string, number>();
  for (const [file, flags] of [
    ["roles.sql", ["--role-only"]],
    ["schema.sql", []],
    ["data.sql", ["--data-only", "--use-copy"]],
  ] as const) {
    if (file === "data.sql") before = await liveTableCounts(params.directUrl);
    console.log(`  dumping ${file}…`);
    const result = sh(supabaseBin(), ["db", "dump", ...target, ...flags, "-f", path.join(dir, file)], {
      redactValue: params.directUrl,
    });
    if (!result.ok) throw new EnvGuardError(`Backup failed while dumping ${file}: ${result.out.trim().slice(-400)}`);
    fs.chmodSync(path.join(dir, file), 0o600);
  }

  console.log("  verifying…");
  const after = await liveTableCounts(params.directUrl);
  const schemaSql = fs.readFileSync(path.join(dir, "schema.sql"), "utf8");
  const dumped = countRowsInDataDump(fs.readFileSync(path.join(dir, "data.sql"), "utf8"));
  const problems: string[] = [];
  for (const table of before.keys()) {
    const [schema, name] = table.split(".");
    if (schema === "public" && !schemaSql.includes(`"public"."${name}"`)) problems.push(`schema.sql has no table ${table}`);
  }
  problems.push(...checkDumpWithinWindow(before, after, dumped));
  // The restore must reproduce exactly what was dumped.
  const expected = new Map([...before.keys()].map((t) => [t, dumped.get(t) ?? 0]));
  if (problems.length === 0) problems.push(...verifyRestore(dir, expected));
  const liveWrites = [...before].filter(([t, n]) => after.get(t) !== n).map(([t]) => t);
  if (liveWrites.length > 0) console.log(`  (live writes during the backup to: ${liveWrites.join(", ")})`);

  const totalRows = [...expected.values()].reduce((a, b) => a + b, 0);
  const manifest = {
    createdAt: new Date().toISOString(),
    label: params.label,
    projectRef: params.projectRef,
    tables: Object.fromEntries(expected),
    liveWritesDuringBackup: liveWrites,
    totalRows,
    files: Object.fromEntries(
      ["roles.sql", "schema.sql", "data.sql"].map((f) => [
        f,
        crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex"),
      ]),
    ),
    verified: problems.length === 0,
    problems,
  };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });

  if (problems.length > 0) {
    // An unverified dump is not a backup, and it still holds customer data:
    // keep only the manifest (why it failed).
    for (const f of ["roles.sql", "schema.sql", "data.sql"]) fs.rmSync(path.join(dir, f), { force: true });
    throw new EnvGuardError(`Backup NOT verified (dump files removed; reasons in ${dir}/manifest.json):\n  - ${problems.join("\n  - ")}`);
  }
  console.log(`\n✓ Backup verified: ${expected.size} tables, ${totalRows} rows, restore-tested.\n  ${dir}`);
  const pruned = pruneBackups(path.dirname(dir), params.label);
  if (pruned.length > 0) console.log(`  retention: removed ${pruned.length} older backup(s)`);
  return dir;
}

// ---------------------------------------------------------------------------
// Narrow SQL deployment
// ---------------------------------------------------------------------------

/// Validates names against prisma/rls/NNN_name.sql; returns file paths.
export function resolveRlsFiles(names: string[]): string[] {
  if (names.length === 0) throw new EnvGuardError("Name the prisma/rls/*.sql files to apply, e.g. 011_due_reminders.sql");
  return names.map((name) => {
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name)) throw new EnvGuardError(`Not an RLS file name: ${name}`);
    const file = path.join(RLS_DIR, name);
    if (!fs.existsSync(file)) throw new EnvGuardError(`No such file: prisma/rls/${name}`);
    return file;
  });
}

async function functionHashes(directUrl: string, names: string[]): Promise<Map<string, string>> {
  const client = new Client({ connectionString: directUrl });
  await client.connect();
  try {
    const { rows } = await client.query<{ name: string; hash: string }>(
      `select n.nspname || '.' || p.proname as name, md5(pg_get_functiondef(p.oid)) as hash
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname || '.' || p.proname = any($1)`,
      [names],
    );
    return new Map(rows.map((r) => [r.name, r.hash]));
  } finally {
    await client.end();
  }
}

/// Applies the named files in ONE transaction (all or nothing), then
/// compares each function they define with the reference database (the
/// local stack), so "deployed" means "identical to what was tested".
export async function applySqlFiles(params: { directUrl: string; files: string[]; referenceUrl?: string }) {
  const sources = params.files.map((file) => ({ name: path.basename(file), sql: fs.readFileSync(file, "utf8") }));
  const functions = [
    ...new Set(sources.flatMap((s) => [...s.sql.matchAll(/create or replace function\s+([a-z_]+\.[a-z_]+)\s*\(/gi)].map((m) => m[1]))),
  ];
  for (const s of sources) {
    console.log(`  ${s.name}  sha256:${crypto.createHash("sha256").update(s.sql).digest("hex").slice(0, 12)}`);
  }

  const client = new Client({ connectionString: params.directUrl });
  await client.connect();
  try {
    await client.query("begin");
    for (const s of sources) await client.query(s.sql);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw new EnvGuardError(`Rolled back, nothing applied: ${(err as Error).message}`);
  } finally {
    await client.end();
  }
  console.log(`  applied ${sources.length} file(s) in one transaction`);

  if (functions.length > 0) {
    const applied = await functionHashes(params.directUrl, functions);
    const reference = params.referenceUrl ? await functionHashes(params.referenceUrl, functions) : null;
    for (const fn of functions) {
      const status = !applied.has(fn)
        ? "MISSING"
        : reference
          ? applied.get(fn) === reference.get(fn)
            ? "matches local"
            : "DIFFERS from local"
          : "present";
      console.log(`  ${fn}: ${status}`);
    }
    if ([...functions].some((fn) => !applied.has(fn) || (reference && applied.get(fn) !== reference.get(fn)))) {
      throw new EnvGuardError("Post-deploy check failed: a function is missing or differs from the tested local version.");
    }
  }
}
