import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";
import { backlogFileName, buildBacklogRows } from "@/components/board/backlogCsv";
import type { BoardCard } from "@/components/board/types";

describe("csvCell", () => {
  it("leaves plain values alone", () => {
    expect(csvCell("Pour slab")).toBe("Pour slab");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes commas, quotes, and newlines (RFC 4180)", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("neutralises spreadsheet formula injection", () => {
    expect(csvCell("=HYPERLINK(\"http://x\")")).toBe("\"'=HYPERLINK(\"\"http://x\"\")\"");
    expect(csvCell("+1 call me")).toBe("'+1 call me");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("-cmd")).toBe("'-cmd");
  });

  it("does not mangle negative numbers", () => {
    expect(csvCell("-12.5")).toBe("-12.5");
    expect(csvCell(-3)).toBe("-3");
  });
});

describe("toCsv", () => {
  it("prefixes a BOM and uses CRLF line endings", () => {
    expect(toCsv([["a", "b"], [1, null]])).toBe("﻿a,b\r\n1,\r\n");
  });
});

const card = (overrides: Partial<BoardCard> = {}): BoardCard => ({
  id: "c1",
  columnId: "col1",
  title: "Pour slab",
  priority: "HIGH",
  isBlocked: false,
  blockedReason: null,
  blockedByCard: null,
  location: "Level 2",
  startDate: null,
  dueDate: new Date("2026-12-10T00:00:00.000Z"),
  position: "a0",
  description: null,
  cardType: { id: "t1", name: "Task", color: "#000" },
  workstream: null,
  assignees: [
    { user: { id: "u1", email: "ana@example.com", fullName: "Ana" }, contact: null },
    { user: null, contact: { id: "k1", name: "Acme Concrete" } },
  ],
  labels: [{ label: { id: "l1", name: "Site", color: "#000" } }],
  checklistItems: [
    { id: "i1", text: "a", isDone: true },
    { id: "i2", text: "b", isDone: false },
  ],
  _count: { comments: 3, attachments: 0 },
  key: "CON-007",
  owner: { id: "u1", email: "ana@example.com", fullName: "Ana" },
  dependsOn: [],
  number: 7,
  parent: null,
  approverId: null,
  approvedAt: null,
  children: [],
  ...overrides,
});

describe("buildBacklogRows", () => {
  const base = {
    columnNames: { col1: "In Progress" },
    cardTypes: [
      { id: "t1", name: "Task", color: "#000" },
      { id: "t2", name: "Inspection", color: "#000" },
    ],
  };

  it("writes a header and one row per card, in the given order", () => {
    const rows = buildBacklogRows({
      ...base,
      cards: [card(), card({ id: "c2", title: "Second" })],
      fields: [],
      fieldValues: {},
    });
    expect(rows).toHaveLength(3);
    expect(rows[0].slice(0, 6)).toEqual(["ID", "Title", "Status", "Type", "Workstream", "Priority"]);
    expect(rows[2][1]).toBe("Second");
  });

  it("flattens card data into readable cells", () => {
    const [header, row] = buildBacklogRows({ ...base, cards: [card()], fields: [], fieldValues: {} });
    const get = (name: string) => row[header.indexOf(name)];
    expect(get("ID")).toBe("CON-007");
    expect(get("Status")).toBe("In Progress");
    expect(get("Priority")).toBe("High");
    expect(get("Workstream")).toBe("");
    expect(get("Owner")).toBe("Ana");
    expect(get("Assignees")).toBe("Ana; Acme Concrete (contact)");
    expect(get("Labels")).toBe("Site");
    expect(get("Due date")).toBe("2026-12-10");
    expect(get("Start date")).toBe("");
    expect(get("Blocked")).toBe("No");
    expect(get("Checklist done")).toBe(1);
    expect(get("Checklist total")).toBe(2);
    expect(get("Comments")).toBe(3);
  });

  it("only fills a custom field for cards of that field's type", () => {
    const [header, taskRow, inspectionRow] = buildBacklogRows({
      ...base,
      cards: [card(), card({ id: "c2", cardType: { id: "t2", name: "Inspection", color: "#000" } })],
      fields: [{ id: "f1", name: "Cost", cardTypeId: "t1" }],
      fieldValues: { c1: { f1: "1500" }, c2: { f1: "should not appear" } },
    });
    const col = header.indexOf("Cost");
    expect(taskRow[col]).toBe("1500");
    expect(inspectionRow[col]).toBe("");
  });

  it("disambiguates a field name shared by two card types", () => {
    const [header] = buildBacklogRows({
      ...base,
      cards: [],
      fields: [
        { id: "f1", name: "Cost", cardTypeId: "t1" },
        { id: "f2", name: "Cost", cardTypeId: "t2" },
        { id: "f3", name: "Zone", cardTypeId: "t1" },
      ],
      fieldValues: {},
    });
    expect(header.slice(-3)).toEqual(["Cost (Task)", "Cost (Inspection)", "Zone"]);
  });
});

describe("backlogFileName", () => {
  it("slugifies the board name and dates the file", () => {
    expect(backlogFileName("Riverside Build: Phase 2!", new Date("2026-12-03T12:00:00Z"))).toBe(
      "riverside-build-phase-2-backlog-2026-12-03.csv",
    );
    expect(backlogFileName("***", new Date("2026-12-03T12:00:00Z"))).toBe("board-backlog-2026-12-03.csv");
  });
});
