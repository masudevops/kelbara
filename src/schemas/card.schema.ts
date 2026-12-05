import { z } from "zod";

const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

export const createCardSchema = z.object({
  boardId: z.string(),
  columnId: z.string(),
  title: z.string().trim().min(1, "Title is required").max(200),
  cardTypeId: z.string().optional(),
  priority: priority.optional(),
});

/// Inline "Add sub-task" in the task panel (roadmap 2.6).
export const addSubtaskSchema = z.object({
  parentCardId: z.string(),
  title: z.string().trim().min(1, "Title is required").max(200),
});

export const updateCardSchema = z.object({
  cardId: z.string(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(10_000).nullable().optional(),
  priority: priority.optional(),
  startDate: z.string().datetime().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  cardTypeId: z.string().nullable().optional(),
  workstreamId: z.string().nullable().optional(),
  location: z.string().max(200).nullable().optional(),
  parentCardId: z.string().nullable().optional(),
});

const assigneeEntry = z
  .object({
    userId: z.string().optional(),
    contactId: z.string().optional(),
  })
  .refine((a) => (a.userId ? !a.contactId : !!a.contactId), {
    message: "Each assignee must be either a member or a contact, not both/neither.",
  });

export const setCardAssigneesSchema = z.object({
  cardId: z.string(),
  assignees: z.array(assigneeEntry),
});

/// Responsible owner (roadmap 2.4); null clears it. Making someone owner
/// also assigns them.
export const setCardOwnerSchema = z.object({
  cardId: z.string(),
  ownerId: z.string().nullable(),
});

/// CSV import (roadmap 2.8). Rows are parsed and mapped in the browser;
/// the server validates every row again and writes all or nothing.
const importCell = z.string().max(10_000).optional();
export const importCardsSchema = z.object({
  boardId: z.string(),
  /// true = validate only (the preview step).
  dryRun: z.boolean(),
  rows: z
    .array(
      z.object({
        title: importCell,
        status: importCell,
        type: importCell,
        workstream: importCell,
        priority: importCell,
        owner: importCell,
        assignees: importCell,
        labels: importCell,
        startDate: importCell,
        dueDate: importCell,
        blocked: importCell,
        blockedReason: importCell,
        location: importCell,
        description: importCell,
      }),
    )
    .min(1, "The file has no rows.")
    .max(200, "Import up to 200 tasks at a time."),
});

export const moveCardSchema = z.object({
  cardId: z.string(),
  columnId: z.string(),
  beforePosition: z.string().nullable(),
  afterPosition: z.string().nullable(),
});

export const toggleBlockedSchema = z.object({
  cardId: z.string(),
  isBlocked: z.boolean(),
  blockedReason: z.string().max(500).nullable().optional(),
  blockedByCardId: z.string().nullable().optional(),
});

export const setCardLabelsSchema = z.object({
  cardId: z.string(),
  labelIds: z.array(z.string()),
});

export const cardByIdSchema = z.object({
  cardId: z.string(),
});

/// `confirm` makes the client state the intent explicitly; the UI only
/// sends it from the permanent-delete confirmation dialog.
export const deleteCardSchema = z.object({
  cardId: z.string(),
  confirm: z.literal(true),
});

export const setCardArchivedSchema = z.object({
  cardId: z.string(),
  archived: z.boolean(),
});

export const listArchivedCardsSchema = z.object({
  boardId: z.string(),
});

export const cleanupDeletedCardFilesSchema = z.object({
  auditLogId: z.string(),
});

export const listCardsByBoardSchema = z.object({
  boardId: z.string(),
});

export const listAssignedToMeSchema = z.object({
  organizationId: z.string(),
});

export const setCardApproverSchema = z.object({
  cardId: z.string(),
  approverId: z.string().nullable(),
});

export const approveCardSchema = z.object({
  cardId: z.string(),
  approved: z.boolean(),
});
