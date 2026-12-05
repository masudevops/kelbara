import type { WorkflowCategory } from "@/lib/workflow";

/// A board template (roadmap 3.1): everything a new board can start with.
/// System templates are these specs in code, versioned; a workspace's own
/// templates (saved from a board) store the same shape as JSON. Shared
/// board components never branch on a template key: anything
/// industry-specific lives here, as data.

export type BoardTemplateColumn = {
  name: string;
  /// Semantic workflow category (roadmap 2.0). Closed categories
  /// (COMPLETED, CANCELLED) make it a done column.
  category?: WorkflowCategory | null;
  /// Legacy flag for templates without categories.
  isDoneColumn?: boolean;
  isBlockedColumn?: boolean;
  /// Cards need sign-off before entering (Epic 16).
  requiresApproval?: boolean;
};

export type BoardTemplateCardType = {
  name: string;
  color: string;
  isDefault?: boolean;
};

export type BoardTemplateWorkstream = { name: string; color: string };

export type BoardTemplateField = {
  name: string;
  type: "TEXT" | "NUMBER" | "SELECT";
  options?: string[];
  /// Task types (by name) that get this field; omitted = every type.
  cardTypes?: string[];
};

export type BoardTemplateLabel = { name: string; color: string };

export type BoardTemplateView = "board" | "list";

export type BoardTemplate = {
  key: string;
  /// Bumped whenever the defaults change; boards record the version they
  /// started from so an upgrade can be offered (never applied on its own).
  version: number;
  label: string;
  /// One line: who it's for.
  useCase?: string;
  description: string;
  /// Suggested task-ID prefix, e.g. "CON". Made unique per workspace.
  prefix?: string;
  defaultView?: BoardTemplateView;
  columns: BoardTemplateColumn[];
  /// Card types are board-scoped (see schema.prisma) — applying this
  /// template creates its own set, isolated from every other board's.
  cardTypes: BoardTemplateCardType[];
  workstreams?: BoardTemplateWorkstream[];
  fields?: BoardTemplateField[];
  /// Workspace labels, created only if no label of that name exists.
  labels?: BoardTemplateLabel[];
};
