import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkDumpWithinWindow, countRowsInDataDump, pruneBackups, resolveRlsFiles } from "../../scripts/lib/db-ops";

describe("countRowsInDataDump", () => {
  it("counts COPY rows per schema-qualified table", () => {
    const sql = [
      "SET session_replication_role = replica;",
      'COPY "auth"."users" ("id") FROM stdin;',
      "u1",
      "\\.",
      'COPY "public"."cards" ("id", "title") FROM stdin;',
      "c1\tOne",
      "c2\tTwo",
      "\\.",
      'COPY "public"."labels" ("id") FROM stdin;',
      "\\.",
    ].join("\n");
    expect(Object.fromEntries(countRowsInDataDump(sql))).toEqual({
      "auth.users": 1,
      "public.cards": 2,
      "public.labels": 0,
    });
  });
});

describe("resolveRlsFiles", () => {
  it("accepts only existing prisma/rls/NNN_name.sql files", () => {
    expect(resolveRlsFiles(["011_due_reminders.sql"])[0]).toMatch(/prisma\/rls\/011_due_reminders\.sql$/);
    expect(() => resolveRlsFiles([])).toThrow(/Name the/);
    expect(() => resolveRlsFiles(["../apply.ts"])).toThrow(/Not an RLS file/);
    expect(() => resolveRlsFiles(["999_missing.sql"])).toThrow(/No such file/);
  });
});

describe("checkDumpWithinWindow", () => {
  const m = (o: Record<string, number>) => new Map(Object.entries(o));
  it("accepts a dump taken while rows were being added or removed", () => {
    expect(checkDumpWithinWindow(m({ c: 7 }), m({ c: 8 }), m({ c: 7 }))).toEqual([]);
    expect(checkDumpWithinWindow(m({ c: 7 }), m({ c: 8 }), m({ c: 8 }))).toEqual([]);
    expect(checkDumpWithinWindow(m({ c: 9 }), m({ c: 8 }), m({ c: 9 }))).toEqual([]);
  });
  it("rejects a dump outside the window (missing or extra rows)", () => {
    expect(checkDumpWithinWindow(m({ c: 7 }), m({ c: 8 }), m({ c: 6 }))).toHaveLength(1);
    expect(checkDumpWithinWindow(m({ c: 7 }), m({ c: 7 }), m({ c: 9 }))).toHaveLength(1);
    expect(checkDumpWithinWindow(m({ c: 3 }), m({ c: 3 }), m({}))).toHaveLength(1);
  });
});

describe("pruneBackups", () => {
  it("keeps the newest verified backups per label and removes the rest", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "kelbara-prune-"));
    const make = (name: string, verified: boolean) => {
      fs.mkdirSync(path.join(root, name));
      fs.writeFileSync(path.join(root, name, "manifest.json"), JSON.stringify({ verified }));
    };
    for (let i = 1; i <= 7; i++) make(`production-2026-12-0${i}`, true);
    make("production-2026-12-08", false);
    make("local-2026-12-01", true);

    const removed = pruneBackups(root, "production", 5);
    expect(removed.sort()).toEqual(["production-2026-12-01", "production-2026-12-02", "production-2026-12-08"]);
    expect(fs.readdirSync(root).sort()).toEqual([
      "local-2026-12-01",
      "production-2026-12-03",
      "production-2026-12-04",
      "production-2026-12-05",
      "production-2026-12-06",
      "production-2026-12-07",
    ]);
  });
});
