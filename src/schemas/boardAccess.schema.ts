import { z } from "zod";

const role = z.enum(["VIEWER", "EDITOR", "MANAGER"]);

export const boardAccessGetSchema = z.object({ boardId: z.string() });
export const boardAccessVisibilitySchema = z.object({
  boardId: z.string(),
  visibility: z.enum(["WORKSPACE", "RESTRICTED"]),
});
export const boardAccessMemberSchema = z.object({ boardId: z.string(), userId: z.string(), role });
export const boardAccessRemoveSchema = z.object({ boardId: z.string(), userId: z.string() });
