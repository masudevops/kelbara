import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const name = z.string().trim().min(1, "Name is required").max(40);

export const listWorkstreamsSchema = z.object({ boardId: z.string() });

export const createWorkstreamSchema = z.object({
  boardId: z.string(),
  name,
  color: hexColor.default("#6B7280"),
});

export const updateWorkstreamSchema = z.object({
  workstreamId: z.string(),
  name: name.optional(),
  color: hexColor.optional(),
});

export const deleteWorkstreamSchema = z.object({ workstreamId: z.string() });

/// The board's workstreams in their new order (every one, once).
export const reorderWorkstreamsSchema = z.object({
  boardId: z.string(),
  workstreamIds: z.array(z.string()).min(1).max(100),
});
