import { z } from "zod";
import { ACTIONS, TRIGGERS } from "@/lib/automation-rules";

export const listAutomationsSchema = z.object({
  boardId: z.string(),
});

/// Which fields are required depends on trigger/action — checked by
/// validateAutomationShape (src/lib/automation-rules.ts) in the router.
export const createAutomationSchema = z.object({
  organizationId: z.string(),
  boardId: z.string(),
  name: z.string().trim().min(1, "Name is required").max(100),
  trigger: z.enum(TRIGGERS).default("COLUMN_ENTERED"),
  triggerColumnId: z.string().nullable().optional(),
  action: z.enum(ACTIONS).default("NOTIFY_ASSIGNEE"),
  actionColumnId: z.string().nullable().optional(),
  actionLabelId: z.string().nullable().optional(),
  actionUserId: z.string().nullable().optional(),
});

export const updateAutomationSchema = z.object({
  automationId: z.string(),
  enabled: z.boolean(),
});

export const deleteAutomationSchema = z.object({
  automationId: z.string(),
});
