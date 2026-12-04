import { describe, expect, it } from "vitest";
import {
  allowedActions,
  describeAutomation,
  normalizeAutomation,
  validateAutomationShape,
} from "@/lib/automation-rules";

describe("allowedActions", () => {
  it("limits overdue automations to label and assign", () => {
    expect(allowedActions("CARD_OVERDUE")).toEqual(["ADD_LABEL", "ASSIGN_USER"]);
    expect(allowedActions("COLUMN_ENTERED")).toContain("MOVE_TO_COLUMN");
  });
});

describe("validateAutomationShape", () => {
  it("accepts the original column-entered → notify rule", () => {
    expect(validateAutomationShape({ trigger: "COLUMN_ENTERED", triggerColumnId: "c1", action: "NOTIFY_ASSIGNEE" })).toBeNull();
  });

  it("requires the trigger column for COLUMN_ENTERED", () => {
    expect(validateAutomationShape({ trigger: "COLUMN_ENTERED", action: "NOTIFY_ASSIGNEE" })).toMatch(/column/);
  });

  it("requires each action's target", () => {
    expect(validateAutomationShape({ trigger: "CARD_ASSIGNED", action: "MOVE_TO_COLUMN" })).toMatch(/column/);
    expect(validateAutomationShape({ trigger: "CARD_ASSIGNED", action: "ADD_LABEL" })).toMatch(/label/);
    expect(validateAutomationShape({ trigger: "CARD_ASSIGNED", action: "ASSIGN_USER" })).toMatch(/assign/);
  });

  it("rejects a move back into the column that triggered it", () => {
    expect(
      validateAutomationShape({
        trigger: "COLUMN_ENTERED",
        triggerColumnId: "c1",
        action: "MOVE_TO_COLUMN",
        actionColumnId: "c1",
      }),
    ).toMatch(/can't be moved/);
  });

  it("rejects actions overdue automations can't run", () => {
    expect(validateAutomationShape({ trigger: "CARD_OVERDUE", action: "MOVE_TO_COLUMN", actionColumnId: "c1" })).toMatch(
      /Overdue/,
    );
    expect(validateAutomationShape({ trigger: "CARD_OVERDUE", action: "ADD_LABEL", actionLabelId: "l1" })).toBeNull();
  });
});

describe("normalizeAutomation", () => {
  it("keeps only the fields the trigger and action use", () => {
    expect(
      normalizeAutomation({
        trigger: "CARD_ASSIGNED",
        triggerColumnId: "c1",
        action: "ADD_LABEL",
        actionColumnId: "c2",
        actionLabelId: "l1",
        actionUserId: "u1",
      }),
    ).toEqual({
      trigger: "CARD_ASSIGNED",
      triggerColumnId: null,
      action: "ADD_LABEL",
      actionColumnId: null,
      actionLabelId: "l1",
      actionUserId: null,
    });
  });
});

describe("describeAutomation", () => {
  it("reads as a sentence", () => {
    expect(
      describeAutomation({ trigger: "COLUMN_ENTERED", action: "NOTIFY_ASSIGNEE", triggerColumn: { name: "Done" } }),
    ).toBe('When a card enters "Done" → notify its assignees');
    expect(
      describeAutomation({
        trigger: "CARD_OVERDUE",
        action: "ASSIGN_USER",
        actionUser: { fullName: null, email: "pm@example.com" },
      }),
    ).toBe("When a card becomes overdue → assign it to pm@example.com");
    expect(describeAutomation({ trigger: "CARD_ASSIGNED", action: "ADD_LABEL", actionLabel: null })).toBe(
      'When a card gets a new assignee → add the label "a deleted label"',
    );
  });
});
