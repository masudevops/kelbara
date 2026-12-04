import { describe, it, expect } from "vitest";
import { checkDumpWithinWindow, countRowsInDataDump, resolveRlsFiles } from "../../scripts/lib/db-ops";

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
