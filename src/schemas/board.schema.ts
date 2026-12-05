import { z } from "zod";

export const createBoardSchema = z.object({
  organizationId: z.string(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  description: z.string().trim().max(500).optional(),
  /// A workspace template (row id).
  templateId: z.string().optional(),
  /// A system template (roadmap 3.1), e.g. "CONSTRUCTION"; current version.
  templateKey: z.enum(["CONSTRUCTION", "IT_DEV", "GENERAL_PM"]).optional(),
  /// What to keep from the template (roadmap 3.6). Omitted = everything.
  choices: z
    .object({
      workstreams: z.boolean().optional(),
      fields: z.boolean().optional(),
      labels: z.boolean().optional(),
      signOff: z.boolean().optional(),
    })
    .optional(),
  /// Task-ID prefix; omitted = the template's suggestion, or derived from the name.
  keyPrefix: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,4}$/, "Use 2–5 letters or digits, starting with a letter."))
    .optional(),
});

/// The prefix a new board would get (roadmap 3.1).
export const suggestPrefixSchema = z.object({
  organizationId: z.string(),
  /// A template prefix ("CON") or the board name.
  hint: z.string().trim().max(80),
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
