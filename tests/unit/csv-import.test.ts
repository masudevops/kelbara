import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "@/lib/csv";
import { guessField, resolveImportRows, type ImportLookups } from "@/lib/csvImport";

describe("parseCsv", () => {
  it("reads quotes, embedded commas/newlines, CRLF and a BOM", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n"two\nlines",\n\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["two\nlines", ""],
    ]);
  });
  it("round-trips an export, including neutralised formulas", () => {
    const rows = [["Title", "Notes"], ["=SUM(A1)", "-12.5"], ["plain", "+call"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("guessField", () => {
  it("maps export headers and common synonyms", () => {
    expect(guessField("Due date")).toBe("dueDate");
    expect(guessField(" collaborators ")).toBe("assignees");
    expect(guessField("ID")).toBeNull();
  });
});

const lookups: ImportLookups = {
  columns: [
    { id: "todo", name: "To Do", isDoneColumn: false, requiresApproval: false },
    { id: "done", name: "Done", isDoneColumn: true, requiresApproval: true },
  ],
  cardTypes: [{ id: "t1", name: "Task" }],
  workstreams: [{ id: "w1", name: "Electrical" }],
  labels: [{ id: "l1", name: "Permit" }],
  people: [
    { userId: "u1", email: "ana@x.test", fullName: "Ana Diaz" },
    { userId: "u2", email: "sam1@x.test", fullName: "Sam" },
    { userId: "u3", email: "sam2@x.test", fullName: "Sam" },
  ],
  contacts: [{ id: "k1", name: "Acme Concrete" }],
};

describe("resolveImportRows", () => {
  it("builds drafts with defaults and the owner among assignees", () => {
    const { drafts, errors } = resolveImportRows(
      [
        {
          title: "Pour slab",
          status: "to do",
          type: "task",
          priority: "High",
          owner: "ana@x.test",
          assignees: "Acme Concrete (contact); sam1@x.test",
          labels: "permit",
          dueDate: "2026-12-31",
          blocked: "Yes",
          blockedReason: "Rain",
        },
        { title: "Minimal" },
      ],
      lookups,
    );
    expect(errors).toEqual([]);
    expect(drafts[0]).toMatchObject({
      columnId: "todo",
      cardTypeId: "t1",
      priority: "HIGH",
      ownerId: "u1",
      assignees: [{ contactId: "k1" }, { userId: "u2" }, { userId: "u1" }],
      labelIds: ["l1"],
      isBlocked: true,
      blockedReason: "Rain",
    });
    expect(drafts[0].dueDate?.toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(drafts[1]).toMatchObject({ columnId: "todo", priority: "MEDIUM", ownerId: null, isBlocked: null });
  });

  it("never creates anything implicitly: unknowns are row errors", () => {
    const { drafts, errors } = resolveImportRows(
      [
        { title: "", status: "Nowhere" },
        { title: "x", type: "Epic", labels: "New label", owner: "stranger@x.test" },
        { title: "y", assignees: "Sam", priority: "P1", dueDate: "31/12/2026", blocked: "maybe" },
        { title: "z", status: "Done" },
        { title: "w", startDate: "2026-12-10", dueDate: "2026-12-01" },
      ],
      lookups,
    );
    expect(drafts).toEqual([]);
    expect(errors.map((e) => e.row)).toEqual([1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 5]);
    expect(errors.find((e) => e.row === 3 && /Sam/.test(e.message))?.message).toMatch(/Use their email/);
    expect(errors.find((e) => e.row === 4)?.message).toMatch(/needs sign-off/);
  });
});

describe("resolveImportRows: workstreams", () => {
  it("matches a workstream by name and rejects unknown ones", () => {
    const ok = resolveImportRows([{ title: "Wire unit 4", workstream: " electrical " }], lookups);
    expect(ok.errors).toEqual([]);
    expect(ok.drafts[0].workstreamId).toBe("w1");
    const bad = resolveImportRows([{ title: "Paint", workstream: "Finishes" }], lookups);
    expect(bad.errors[0].message).toMatch(/Workstream "Finishes" doesn't exist/);
    expect(resolveImportRows([{ title: "No stream" }], lookups).drafts[0].workstreamId).toBeNull();
  });
});
