import { describe, it, expect } from "vitest";
import { countRowsInDataDump, resolveRlsFiles } from "../../scripts/lib/db-ops";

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
