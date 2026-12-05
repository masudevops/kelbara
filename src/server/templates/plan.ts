/// Pure template logic (roadmap 3.1): normalising a spec, applying the
/// creation-time choices, and planning an upgrade. No I/O, so it's
/// unit-tested in tests/unit/templates.test.ts; workflowTemplate.service.ts
/// does the reads and writes.
import { z } from "zod";
import { WORKFLOW_CATEGORIES, isClosedCategory, type WorkflowCategory } from "@/lib/workflow";
import type { BoardTemplate, BoardTemplateColumn } from "./types";

const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const name = z.string().trim().min(1).max(60);

/// The JSON a workspace template stores (workflow_templates.spec).
export const templateSpecSchema = z.object({
  columns: z
    .array(
      z.object({
        name,
        category: z.enum(WORKFLOW_CATEGORIES).nullable().optional(),
        isDoneColumn: z.boolean().optional(),
        isBlockedColumn: z.boolean().optional(),
        requiresApproval: z.boolean().optional(),
      }),
    )
    .max(30),
  cardTypes: z.array(z.object({ name, color, isDefault: z.boolean().optional() })).max(40),
  workstreams: z.array(z.object({ name: name.max(40), color })).max(40).optional(),
  fields: z
    .array(
      z.object({
        name,
        type: z.enum(["TEXT", "NUMBER", "SELECT"]),
        options: z.array(z.string().trim().min(1).max(60)).max(50).optional(),
        cardTypes: z.array(name).optional(),
      }),
    )
    .max(60)
    .optional(),
  labels: z.array(z.object({ name: name.max(40), color })).max(20).optional(),
  prefix: z.string().regex(/^[A-Z][A-Z0-9]{1,4}$/).optional(),
  defaultView: z.enum(["board", "list"]).optional(),
});
export type TemplateSpec = z.infer<typeof templateSpecSchema>;

export type ResolvedColumn = {
  name: string;
  category: WorkflowCategory | null;
  isDoneColumn: boolean;
  isBlockedColumn: boolean;
  requiresApproval: boolean;
};

/// Category and done flag kept consistent, whichever the spec gave.
export function resolveColumn(col: BoardTemplateColumn): ResolvedColumn {
  const category = col.category ?? (col.isDoneColumn ? "COMPLETED" : null);
  return {
    name: col.name,
    category,
    isDoneColumn: col.category ? isClosedCategory(col.category) : !!col.isDoneColumn,
    isBlockedColumn: !!col.isBlockedColumn,
    requiresApproval: !!col.requiresApproval,
  };
}

/// What the person creating a board chose to keep (roadmap 3.6).
export type TemplateChoices = {
  workstreams?: boolean;
  fields?: boolean;
  labels?: boolean;
  /// Sign-off before entering the completed column(s).
  signOff?: boolean;
};

export function applyChoices(spec: TemplateSpec, choices: TemplateChoices = {}): TemplateSpec {
  return {
    ...spec,
    columns: spec.columns.map((c) => {
      const closed = resolveColumn(c).isDoneColumn;
      return choices.signOff === undefined || !closed ? c : { ...c, requiresApproval: choices.signOff };
    }),
    workstreams: choices.workstreams === false ? [] : spec.workstreams,
    fields: choices.fields === false ? [] : spec.fields,
    labels: choices.labels === false ? [] : spec.labels,
  };
}

export function specFromTemplate(t: BoardTemplate): TemplateSpec {
  return {
    columns: t.columns,
    cardTypes: t.cardTypes,
    workstreams: t.workstreams ?? [],
    fields: t.fields ?? [],
    labels: t.labels ?? [],
    prefix: t.prefix,
    defaultView: t.defaultView,
  };
}

/// The field definitions a spec asks for, one per (task type, field).
/// A field naming a task type the spec doesn't have is skipped.
export function fieldPlacements(spec: TemplateSpec): { cardType: string; field: NonNullable<TemplateSpec["fields"]>[number] }[] {
  const types = spec.cardTypes.map((t) => t.name);
  return (spec.fields ?? []).flatMap((field) =>
    (field.cardTypes ?? types).filter((t) => types.includes(t)).map((cardType) => ({ cardType, field })),
  );
}

const key = (s: string) => s.trim().toLowerCase();

export type BoardState = {
  columns: { id: string; name: string; category: WorkflowCategory | null; isDoneColumn: boolean }[];
  cardTypes: { id: string; name: string }[];
  workstreams: { name: string }[];
  /// Field names per card type id.
  fields: { cardTypeId: string; name: string }[];
  labels: { name: string }[];
};

export type UpgradePlan = {
  cardTypes: TemplateSpec["cardTypes"];
  workstreams: NonNullable<TemplateSpec["workstreams"]>;
  /// Missing fields, on task types that exist now or are being added.
  fields: { cardType: string; field: NonNullable<TemplateSpec["fields"]>[number] }[];
  labels: NonNullable<TemplateSpec["labels"]>;
  /// Uncategorised columns whose name matches a template column with the
  /// same open/closed meaning.
  categories: { columnId: string; column: string; category: WorkflowCategory }[];
  /// Template columns the board doesn't have. Shown, never added: the
  /// board's workflow is its own.
  workflowDifferences: string[];
};

/// An additive upgrade: only adds what's missing (matched by name, ignoring
/// case) and fills unset categories. Nothing is renamed, removed or changed.
export function planUpgrade(spec: TemplateSpec, board: BoardState): UpgradePlan {
  const has = (list: { name: string }[], n: string) => list.some((x) => key(x.name) === key(n));
  const cardTypes = spec.cardTypes.filter((t) => !has(board.cardTypes, t.name));
  const typeNames = new Map(board.cardTypes.map((t) => [key(t.name), t.id]));
  const fields = fieldPlacements(spec).filter(({ cardType, field }) => {
    const typeId = typeNames.get(key(cardType));
    return !typeId || !board.fields.some((f) => f.cardTypeId === typeId && key(f.name) === key(field.name));
  });
  const categories: UpgradePlan["categories"] = [];
  for (const col of board.columns) {
    if (col.category) continue;
    const match = spec.columns.map(resolveColumn).find((c) => key(c.name) === key(col.name));
    if (match?.category && isClosedCategory(match.category) === col.isDoneColumn) {
      categories.push({ columnId: col.id, column: col.name, category: match.category });
    }
  }
  return {
    cardTypes,
    workstreams: (spec.workstreams ?? []).filter((w) => !has(board.workstreams, w.name)),
    fields,
    labels: (spec.labels ?? []).filter((l) => !has(board.labels, l.name)),
    categories,
    workflowDifferences: spec.columns.filter((c) => !has(board.columns, c.name)).map((c) => c.name),
  };
}

export function isEmptyPlan(plan: UpgradePlan): boolean {
  return !plan.cardTypes.length && !plan.workstreams.length && !plan.fields.length && !plan.labels.length && !plan.categories.length;
}
