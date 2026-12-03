/// Which trigger/action combinations exist and what each needs (Epic 17).
/// Pure — shared by the router (validation) and the settings UI (which
/// options to offer, how to describe a rule).

export const TRIGGERS = ["COLUMN_ENTERED", "CARD_ASSIGNED", "CARD_OVERDUE"] as const;
export const ACTIONS = ["NOTIFY_ASSIGNEE", "MOVE_TO_COLUMN", "ADD_LABEL", "ASSIGN_USER"] as const;
export type Trigger = (typeof TRIGGERS)[number];
export type Action = (typeof ACTIONS)[number];

export const TRIGGER_LABELS: Record<Trigger, string> = {
  COLUMN_ENTERED: "When a card enters",
  CARD_ASSIGNED: "When a card gets a new assignee",
  CARD_OVERDUE: "When a card becomes overdue",
};

export const ACTION_LABELS: Record<Action, string> = {
  NOTIFY_ASSIGNEE: "notify its assignees",
  MOVE_TO_COLUMN: "move it to",
  ADD_LABEL: "add the label",
  ASSIGN_USER: "assign it to",
};

/// CARD_OVERDUE runs in the daily cron's SQL function, which only
/// implements these two (prisma/rls/012_automation_runs.sql): a move
/// needs fractional-position maths that belongs in app code, and a
/// notification would duplicate Epic 15's overdue reminder.
export function allowedActions(trigger: Trigger): Action[] {
  return trigger === "CARD_OVERDUE" ? ["ADD_LABEL", "ASSIGN_USER"] : [...ACTIONS];
}

export type AutomationShape = {
  trigger: Trigger;
  triggerColumnId?: string | null;
  action: Action;
  actionColumnId?: string | null;
  actionLabelId?: string | null;
  actionUserId?: string | null;
};

/// Shape-only checks (no DB): required fields present, combination
/// allowed. Returns an error message, or null if valid. The router
/// separately checks the referenced rows exist in the right board/org.
export function validateAutomationShape(a: AutomationShape): string | null {
  if (a.trigger === "COLUMN_ENTERED" && !a.triggerColumnId) return "Pick the column that triggers this automation.";
  if (!allowedActions(a.trigger).includes(a.action)) {
    return "Overdue automations can only add a label or assign someone.";
  }
  if (a.action === "MOVE_TO_COLUMN") {
    if (!a.actionColumnId) return "Pick the column to move the card to.";
    if (a.trigger === "COLUMN_ENTERED" && a.actionColumnId === a.triggerColumnId) {
      return "A card can't be moved to the column it just entered.";
    }
  }
  if (a.action === "ADD_LABEL" && !a.actionLabelId) return "Pick the label to add.";
  if (a.action === "ASSIGN_USER" && !a.actionUserId) return "Pick who to assign.";
  return null;
}

/// Keeps only the target field the action uses (and the trigger column
/// only for COLUMN_ENTERED), so a stored automation never carries a
/// stale, ignored reference.
export function normalizeAutomation<T extends AutomationShape>(a: T) {
  return {
    trigger: a.trigger,
    triggerColumnId: a.trigger === "COLUMN_ENTERED" ? (a.triggerColumnId ?? null) : null,
    action: a.action,
    actionColumnId: a.action === "MOVE_TO_COLUMN" ? (a.actionColumnId ?? null) : null,
    actionLabelId: a.action === "ADD_LABEL" ? (a.actionLabelId ?? null) : null,
    actionUserId: a.action === "ASSIGN_USER" ? (a.actionUserId ?? null) : null,
  };
}

/// "When a card enters "Done" → notify its assignees"
export function describeAutomation(a: {
  trigger: Trigger;
  action: Action;
  triggerColumn?: { name: string } | null;
  actionColumn?: { name: string } | null;
  actionLabel?: { name: string } | null;
  actionUser?: { fullName: string | null; email: string } | null;
}): string {
  const when =
    a.trigger === "COLUMN_ENTERED"
      ? `${TRIGGER_LABELS[a.trigger]} "${a.triggerColumn?.name ?? "a deleted column"}"`
      : TRIGGER_LABELS[a.trigger];
  let then: string = ACTION_LABELS[a.action];
  if (a.action === "MOVE_TO_COLUMN") then += ` "${a.actionColumn?.name ?? "a deleted column"}"`;
  if (a.action === "ADD_LABEL") then += ` "${a.actionLabel?.name ?? "a deleted label"}"`;
  if (a.action === "ASSIGN_USER") then += ` ${a.actionUser ? (a.actionUser.fullName ?? a.actionUser.email) : "a removed member"}`;
  return `${when} → ${then}`;
}
