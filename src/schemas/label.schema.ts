import { z } from "zod";

const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const listLabelsSchema = z.object({
  organizationId: z.string(),
});

export const createLabelSchema = z.object({
  organizationId: z.string(),
  name: z.string().trim().min(1).max(40),
  color: color.default("#6B7280"),
  /// When creating from a task: the board it's on. Requires edit access
  /// there, so board viewers can't create labels (board-level access).
  boardId: z.string().optional(),
});

export const updateLabelSchema = z.object({
  labelId: z.string(),
  name: z.string().trim().min(1).max(40).optional(),
  color: color.optional(),
});

export const deleteLabelSchema = z.object({ labelId: z.string() });
