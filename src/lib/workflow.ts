/// Standard workflow categories (roadmap 2.3). A column's name is free text;
/// its category is what dashboards, completion and reports go by.
export const WORKFLOW_CATEGORIES = ["NOT_STARTED", "IN_PROGRESS", "IN_REVIEW", "COMPLETED", "CANCELLED"] as const;
export type WorkflowCategory = (typeof WORKFLOW_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<WorkflowCategory, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/// Closed = no longer open work. This is what Column.isDoneColumn means.
export function isClosedCategory(category: WorkflowCategory | null | undefined): boolean {
  return category === "COMPLETED" || category === "CANCELLED";
}

/// The category a column counts as. Columns nobody has categorised keep
/// their old meaning: a done column is COMPLETED, anything else is open
/// but uncategorised (null).
export function effectiveCategory(column: {
  category: WorkflowCategory | null;
  isDoneColumn: boolean;
}): WorkflowCategory | null {
  return column.category ?? (column.isDoneColumn ? "COMPLETED" : null);
}

/// The column update that keeps `category` and `isDoneColumn` consistent,
/// whichever of the two the caller set.
export function syncCategory(
  current: { category: WorkflowCategory | null; isDoneColumn: boolean },
  patch: { category?: WorkflowCategory | null; isDoneColumn?: boolean },
): { category?: WorkflowCategory | null; isDoneColumn?: boolean } {
  if (patch.category !== undefined) {
    return { category: patch.category, isDoneColumn: isClosedCategory(patch.category) };
  }
  if (patch.isDoneColumn === undefined || patch.isDoneColumn === current.isDoneColumn) return {};
  if (patch.isDoneColumn) {
    return { isDoneColumn: true, category: isClosedCategory(current.category) ? current.category : "COMPLETED" };
  }
  return { isDoneColumn: false, category: isClosedCategory(current.category) ? null : current.category };
}
