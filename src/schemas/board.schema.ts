import { z } from "zod";

export const createBoardSchema = z.object({
  organizationId: z.string(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  description: z.string().trim().max(500).optional(),
  templateId: z.string().optional(),
});

export const listBoardsSchema = z.object({
  organizationId: z.string(),
});

export const boardByIdSchema = z.object({
  boardId: z.string(),
});

export const archiveBoardSchema = z.object({
  boardId: z.string(),
});

export type CreateBoardInput = z.infer<typeof createBoardSchema>;

/// Task-ID prefix (roadmap 2.2): 2–5 characters, letters first.
export const setKeyPrefixSchema = z.object({
  boardId: z.string(),
  prefix: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,4}$/, "Use 2–5 letters or digits, starting with a letter.")),
});
