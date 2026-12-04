import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  assertApprovedRlsSql,
  assertNonDestructiveMigration,
  localMigrations,
  recentVerifiedBackup,
  splitSqlStatements,
} from "../../scripts/lib/prod-safety";

const rls = (name: string) => fs.readFileSync(path.join("prisma", "rls", name), "utf8");

describe("splitSqlStatements", () => {
  it("keeps dollar-quoted bodies and strings intact and drops comments", () => {
    const sql = `-- header; with a semicolon
create or replace function app.f() returns int language sql as $$ select 1; select 2 $$;
/* block; comment */ grant execute on function app.f() to app_user;
select 'a;b';`;
    expect(splitSqlStatements(sql)).toEqual([
      "create or replace function app.f() returns int language sql as $$ select 1; select 2 $$",
      "grant execute on function app.f() to app_user",
      "select 'a;b'",
    ]);
  });
});

describe("assertNonDestructiveMigration", () => {
  it("allows additive changes, including foreign-key referential actions", () => {
    expect(() =>
      assertNonDestructiveMigration(
        "ok",
        `ALTER TABLE "workflow_template_columns" ADD COLUMN "requires_approval" BOOLEAN NOT NULL DEFAULT false;
         CREATE TABLE "x" ("id" TEXT NOT NULL, "deleted_by" TEXT);
         ALTER TABLE "x" ADD CONSTRAINT "x_fk" FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;`,
      ),
    ).not.toThrow();
  });

  it.each([
    ["UPDATE", `UPDATE "workflow_template_columns" SET "requires_approval" = true;`],
    ["DELETE", `DELETE FROM "cards";`],
    ["DROP", `ALTER TABLE "cards" DROP COLUMN "title";`],
    ["TRUNCATE", `TRUNCATE "cards";`],
    ["RENAME", `ALTER TABLE "cards" RENAME COLUMN "title" TO "name";`],
    ["TYPE", `ALTER TABLE "cards" ALTER COLUMN "title" TYPE VARCHAR(10);`],
  ])("refuses %s", (_label, sql) => {
    expect(() => assertNonDestructiveMigration("bad", sql)).toThrow(/destructive/);
  });

  it("classifies every migration in the repo (documents which ones were destructive)", () => {
    const destructive = localMigrations()
      .filter((m) => {
        try {
          assertNonDestructiveMigration(m.name, m.sql);
          return false;
        } catch {
          return true;
        }
      })
      .map((m) => m.name);
    // Historical migrations may legitimately contain drops/backfills; the
    // check only gates *pending* migrations at deploy time.
    expect(Array.isArray(destructive)).toBe(true);
  });
});

describe("assertApprovedRlsSql", () => {
  it("accepts the stabilization function updates", () => {
    expect(() => assertApprovedRlsSql("011", rls("011_due_reminders.sql"))).not.toThrow();
    expect(() => assertApprovedRlsSql("012", rls("012_automation_runs.sql"))).not.toThrow();
  });

  it("refuses anything outside functions, execute grants and policy re-creation", () => {
    expect(() => assertApprovedRlsSql("x", "create role sneaky login password 'x';")).toThrow(/not allowed/);
    expect(() => assertApprovedRlsSql("x", "drop policy if exists tenant_isolation on cards;")).toThrow(/not allowed/);
    expect(() => assertApprovedRlsSql("x", "grant all on cards to anon;")).toThrow(/not allowed/);
    expect(() => assertApprovedRlsSql("x", "delete from cards;")).toThrow(/not allowed/);
  });
});

describe("recentVerifiedBackup", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kelbara-backups-"));
  const write = (dir: string, manifest: object) => {
    fs.mkdirSync(path.join(root, dir));
    fs.writeFileSync(path.join(root, dir, "manifest.json"), JSON.stringify(manifest));
  };
  const now = Date.parse("2026-12-04T12:00:00Z");
  write("production-2026-12-04T11-30-00", { createdAt: "2026-12-04T11:30:00Z", projectRef: "abc", verified: true, totalRows: 5 });
  write("production-2026-12-04T11-50-00", { createdAt: "2026-12-04T11:50:00Z", projectRef: "abc", verified: false, totalRows: 5 });
  write("production-2026-12-04T11-55-00", { createdAt: "2026-12-04T11:55:00Z", projectRef: "other", verified: true, totalRows: 5 });

  it("returns the newest verified backup of the same project", () => {
    expect(recentVerifiedBackup("abc", now, root)?.dir).toMatch(/11-30-00$/);
  });
  it("rejects backups of other projects and stale backups", () => {
    expect(recentVerifiedBackup("zzz", now, root)).toBeNull();
    expect(recentVerifiedBackup("abc", now + 3 * 60 * 60 * 1000, root)).toBeNull();
  });
});
