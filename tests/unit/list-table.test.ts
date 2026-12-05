import { describe, expect, it } from "vitest";
import {
  BUILTIN_COLUMNS,
  customFieldColumns,
  groupCards,
  matchesText,
  parseListPrefs,
  sortCards,
  visibleColumns,
  DEFAULT_LIST_PREFS,
  type ListContext,
} from "@/components/board/listTable";
import type { BoardCard } from "@/components/board/types";

const card = (o: Partial<BoardCard>): BoardCard => ({
  id: "c",
  key: "OPS-001",
  number: 1,
  columnId: "todo",
  title: "Task",
  priority: "MEDIUM",
  isBlocked: false,
  blockedReason: null,
  blockedByCard: null,
  location: null,
  startDate: null,
  dueDate: null,
  position: "a0",
  description: null,
  cardType: null,
  workstream: null,
  assignees: [],
  owner: null,
  dependsOn: [],
  labels: [],
  checklistItems: [],
  _count: { comments: 0, attachments: 0 },
  parent: null,
  approverId: null,
  approvedAt: null,
  children: [],
  ...o,
});

const ana = { id: "u1", email: "ana@x.test", fullName: "Ana" };
const ctx: ListContext = {
  statuses: new Map([
    ["todo", { name: "To Do", order: 0 }],
    ["doing", { name: "Doing", order: 1 }],
    ["done", { name: "Done", order: 2 }],
  ]),
  fieldValues: { a: { f1: "10" }, b: { f1: "9" }, c: { f1: "" } },
};

const a = card({ id: "a", key: "OPS-003", number: 3, title: "Bravo", columnId: "doing", priority: "LOW", dueDate: new Date("2026-12-10") });
const b = card({ id: "b", key: "OPS-001", number: 1, title: "alpha", columnId: "done", priority: "URGENT", owner: ana, assignees: [{ user: ana, contact: null }] });
const c = card({ id: "c", key: "OPS-002", number: 2, title: "Charlie", columnId: "todo", priority: "HIGH", dueDate: new Date("2026-12-01") });

describe("sortCards", () => {
  it("defaults to board order (status, then position)", () => {
    expect(sortCards([a, b, c], null, ctx).map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
  it("sorts by ID numerically and by title case-insensitively", () => {
    expect(sortCards([a, b, c], { key: "key", dir: "asc" }, ctx).map((x) => x.key)).toEqual(["OPS-001", "OPS-002", "OPS-003"]);
    expect(sortCards([a, b, c], { key: "title", dir: "desc" }, ctx).map((x) => x.title)).toEqual(["Charlie", "Bravo", "alpha"]);
  });
  it("keeps empty values last in both directions", () => {
    expect(sortCards([a, b, c], { key: "dueDate", dir: "asc" }, ctx).map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(sortCards([a, b, c], { key: "dueDate", dir: "desc" }, ctx).map((x) => x.id)).toEqual(["a", "c", "b"]);
  });
  it("sorts priority by urgency and numeric custom fields as numbers", () => {
    expect(sortCards([a, b, c], { key: "priority", dir: "asc" }, ctx).map((x) => x.priority)).toEqual(["URGENT", "HIGH", "LOW"]);
    expect(sortCards([a, b, c], { key: "cf:f1", dir: "asc" }, ctx).map((x) => x.id)).toEqual(["b", "a", "c"]);
  });
});

describe("groupCards", () => {
  it("groups by status in board order and keeps the sort inside groups", () => {
    const groups = groupCards([b, a, c], "status", ctx);
    expect(groups.map((g) => g.label)).toEqual(["To Do", "Doing", "Done"]);
  });
  it("puts tasks without an owner last", () => {
    const groups = groupCards([a, b, c], "owner", ctx);
    expect(groups.map((g) => [g.label, g.cards.length])).toEqual([["Ana", 1], ["No owner", 2]]);
  });
  it("no grouping is one group", () => {
    expect(groupCards([a, b], "none", ctx)).toHaveLength(1);
  });
});

describe("matchesText", () => {
  it("finds by ID, title, owner and label", () => {
    expect(matchesText(b, "ops-001")).toBe(true);
    expect(matchesText(a, "brav")).toBe(true);
    expect(matchesText(b, "ana")).toBe(true);
    expect(matchesText(a, "ana")).toBe(false);
    expect(matchesText(a, "  ")).toBe(true);
  });
});

describe("column preferences", () => {
  it("defaults, always keeps ID and Title, drops unknown ids and applies widths", () => {
    const all = [...BUILTIN_COLUMNS, ...customFieldColumns([{ id: "f1", name: "Cost", cardTypeId: "t" }], [])];
    expect(visibleColumns(all, DEFAULT_LIST_PREFS).map((c) => c.id)).not.toContain("cf:f1");
    const cols = visibleColumns(all, { ...DEFAULT_LIST_PREFS, visible: ["cf:f1", "gone", "owner"], widths: { owner: 300 } });
    expect(cols.map((c) => c.id)).toEqual(["key", "title", "owner", "cf:f1"]);
    expect(cols.find((c) => c.id === "owner")?.width).toBe(300);
  });
  it("disambiguates custom fields sharing a name", () => {
    const cols = customFieldColumns(
      [
        { id: "f1", name: "Cost", cardTypeId: "t1" },
        { id: "f2", name: "Cost", cardTypeId: "t2" },
      ],
      [
        { id: "t1", name: "Task" },
        { id: "t2", name: "Bug" },
      ],
    );
    expect(cols.map((c) => c.label)).toEqual(["Cost (Task)", "Cost (Bug)"]);
  });
  it("parses saved prefs defensively", () => {
    expect(parseListPrefs("not json")).toEqual(DEFAULT_LIST_PREFS);
    expect(parseListPrefs(null)).toEqual(DEFAULT_LIST_PREFS);
    expect(
      parseListPrefs(JSON.stringify({ visible: ["a", 3], widths: { a: 9999, b: "x" }, sort: { key: "k", dir: "up" }, groupBy: "weird" })),
    ).toEqual({ visible: ["a"], widths: { a: 640 }, sort: null, groupBy: "none" });
  });
});

import { normalizeTaskKey } from "@/lib/taskKey";
describe("normalizeTaskKey", () => {
  it("accepts IDs as people type them", () => {
    expect(normalizeTaskKey("ops-9")).toBe("OPS-009");
    expect(normalizeTaskKey(" Con-0012 ")).toBe("CON-012");
    expect(normalizeTaskKey("IT-1234")).toBe("IT-1234");
    expect(normalizeTaskKey("pour slab")).toBeNull();
  });
});

describe("workstreams (roadmap 2.3)", () => {
  const civil = { id: "w1", name: "Civil", color: "#000" };
  const electrical = { id: "w2", name: "Electrical", color: "#000" };
  // Board order: Electrical before Civil, not alphabetical.
  const wctx: ListContext = { ...ctx, workstreamOrder: new Map([["w2", 0], ["w1", 1]]) };
  const x = { ...a, workstream: civil };
  const y = { ...b, workstream: electrical };
  const z = { ...c, workstream: null };

  it("groups in board order with 'No workstream' last", () => {
    expect(groupCards([x, z, y], "workstream", wctx).map((g) => g.label)).toEqual(["Electrical", "Civil", "No workstream"]);
  });

  it("sorts by board order, tasks without one last", () => {
    expect(sortCards([z, x, y], { key: "workstream", dir: "asc" }, wctx).map((t) => t.id)).toEqual(["b", "a", "c"]);
  });

  it("keeps a saved workstream grouping", () => {
    expect(parseListPrefs(JSON.stringify({ groupBy: "workstream" })).groupBy).toBe("workstream");
  });
});
