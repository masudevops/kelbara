import { describe, expect, it } from "vitest";
import { BUILT_IN_TEMPLATES, SYSTEM_TEMPLATES } from "@/server/templates";
import {
  applyChoices,
  fieldPlacements,
  isEmptyPlan,
  planUpgrade,
  resolveColumn,
  specFromTemplate,
  templateSpecSchema,
  type BoardState,
} from "@/server/templates/plan";

describe("system templates (roadmap 3.2–3.4)", () => {
  it("are valid specs with one default task type, closed final column and resolvable fields", () => {
    for (const t of SYSTEM_TEMPLATES) {
      const spec = specFromTemplate(t);
      expect(templateSpecSchema.safeParse(spec).success, t.key).toBe(true);
      expect(t.cardTypes.filter((c) => c.isDefault), t.key).toHaveLength(1);
      expect(resolveColumn(t.columns.at(-1)!).isDoneColumn, t.key).toBe(true);
      expect(t.columns.every((c) => c.category), t.key).toBe(true);
      // Every field names task types that exist in the template.
      const types = t.cardTypes.map((c) => c.name);
      for (const f of t.fields ?? []) for (const ct of f.cardTypes ?? []) expect(types, `${t.key}/${f.name}`).toContain(ct);
      expect(t.version).toBeGreaterThanOrEqual(2);
    }
  });

  it("match the brief", () => {
    const con = BUILT_IN_TEMPLATES.CONSTRUCTION;
    expect(con.columns.map((c) => c.name)).toEqual(["Backlog", "Scheduled", "In Progress", "Inspection / Review", "Complete"]);
    expect(con.cardTypes.map((c) => c.name)).toContain("Punch List");
    expect(con.columns.map((c) => c.name)).not.toContain("Punch List");
    expect(con.prefix).toBe("CON");
    expect(BUILT_IN_TEMPLATES.IT_DEV.columns.map((c) => c.name)).toEqual([
      "Backlog",
      "To Do",
      "In Progress",
      "Code Review",
      "QA / Testing",
      "Done",
    ]);
    expect(BUILT_IN_TEMPLATES.IT_DEV.prefix).toBe("DEV");
    expect(BUILT_IN_TEMPLATES.GENERAL_PM.columns.map((c) => c.name)).toEqual(["To Do", "In Progress", "Review", "Done"]);
    expect(BUILT_IN_TEMPLATES.GENERAL_PM.prefix).toBe("PRJ");
  });
});

describe("fieldPlacements", () => {
  it("puts type-specific fields only on their types, and others on every type", () => {
    const spec = specFromTemplate(BUILT_IN_TEMPLATES.CONSTRUCTION);
    const placements = fieldPlacements(spec);
    expect(placements.filter((p) => p.field.name === "Permit Reference").map((p) => p.cardType)).toEqual(["Permit"]);
    const pm = fieldPlacements(specFromTemplate(BUILT_IN_TEMPLATES.GENERAL_PM));
    expect(pm.filter((p) => p.field.name === "Stakeholder")).toHaveLength(7);
  });
});

describe("applyChoices", () => {
  const spec = specFromTemplate(BUILT_IN_TEMPLATES.CONSTRUCTION);
  it("drops what was unticked and leaves the rest", () => {
    const out = applyChoices(spec, { workstreams: false, fields: false, labels: false });
    expect(out.workstreams).toEqual([]);
    expect(out.fields).toEqual([]);
    expect(out.labels).toEqual([]);
    expect(out.cardTypes).toEqual(spec.cardTypes);
  });
  it("toggles sign-off on closed columns only", () => {
    const off = applyChoices(spec, { signOff: false });
    expect(off.columns.map(resolveColumn).filter((c) => c.requiresApproval)).toEqual([]);
    const pm = applyChoices(specFromTemplate(BUILT_IN_TEMPLATES.GENERAL_PM), { signOff: true });
    expect(pm.columns.map(resolveColumn).filter((c) => c.requiresApproval).map((c) => c.name)).toEqual(["Done"]);
  });
});

describe("planUpgrade", () => {
  // A v1 Construction board, as boards created before 3.1 look.
  const v1: BoardState = {
    columns: [
      { id: "c1", name: "Backlog", category: null, isDoneColumn: false },
      { id: "c2", name: "In Progress", category: "IN_PROGRESS", isDoneColumn: false },
      { id: "c3", name: "Punch List", category: null, isDoneColumn: false },
      { id: "c4", name: "complete", category: null, isDoneColumn: true },
      // A done column the template calls open: left alone.
      { id: "c5", name: "Scheduled", category: null, isDoneColumn: true },
    ],
    cardTypes: [
      { id: "t1", name: "Task" },
      { id: "t2", name: "inspection" },
    ],
    workstreams: [{ name: "electrical" }],
    fields: [{ cardTypeId: "t2", name: "Inspection reference" }],
    labels: [{ name: "SAFETY" }],
  };
  const plan = planUpgrade(specFromTemplate(BUILT_IN_TEMPLATES.CONSTRUCTION), v1);

  it("adds only what's missing, matching names case-insensitively", () => {
    expect(plan.cardTypes.map((t) => t.name)).not.toContain("Task");
    expect(plan.cardTypes.map((t) => t.name)).not.toContain("Inspection");
    expect(plan.cardTypes.map((t) => t.name)).toContain("Punch List");
    expect(plan.workstreams.map((w) => w.name)).not.toContain("Electrical");
    expect(plan.fields.some((f) => f.cardType === "Inspection" && f.field.name === "Inspection Reference")).toBe(false);
    expect(plan.fields.some((f) => f.cardType === "Task" && f.field.name === "Contractor / Vendor")).toBe(true);
    expect(plan.labels.map((l) => l.name)).toEqual(["Weather delay"]);
  });

  it("fills unset categories only where open/closed agrees, and never adds columns", () => {
    expect(plan.categories).toEqual([
      { columnId: "c1", column: "Backlog", category: "NOT_STARTED" },
      { columnId: "c4", column: "complete", category: "COMPLETED" },
    ]);
    expect(plan.workflowDifferences).toEqual(["Inspection / Review"]);
  });

  it("is empty once everything's there", () => {
    const spec = specFromTemplate(BUILT_IN_TEMPLATES.GENERAL_PM);
    const full: BoardState = {
      columns: spec.columns.map((c, i) => ({ id: `c${i}`, name: c.name, category: c.category ?? null, isDoneColumn: resolveColumn(c).isDoneColumn })),
      cardTypes: spec.cardTypes.map((t, i) => ({ id: `t${i}`, name: t.name })),
      workstreams: spec.workstreams!,
      fields: fieldPlacements(spec).map((p) => ({ cardTypeId: `t${spec.cardTypes.findIndex((t) => t.name === p.cardType)}`, name: p.field.name })),
      labels: spec.labels!,
    };
    expect(isEmptyPlan(planUpgrade(spec, full))).toBe(true);
  });
});
