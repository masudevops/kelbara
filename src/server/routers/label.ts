import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import { listLabelsSchema, createLabelSchema, updateLabelSchema, deleteLabelSchema } from "@/schemas/label.schema";
import { requireBoardAccess } from "../board-access";
import { assertAdmin } from "../permissions";

/// Labels are workspace-wide (one set shared by every board). Anyone who can
/// edit a task can create one from it; renaming, recolouring and deleting
/// change every board at once, so they're for workspace admins.
export const labelRouter = router({
  list: protectedProcedure.input(listLabelsSchema).query(({ ctx, input }) =>
    ctx.db.label.findMany({
      where: { organizationId: input.organizationId },
      orderBy: { name: "asc" },
    }),
  ),

  create: protectedProcedure.input(createLabelSchema).mutation(async ({ ctx, input }) => {
    if (input.boardId) {
      const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "edit");
      if (access.organizationId !== input.organizationId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That board is in another workspace." });
      }
    }
    const existing = await ctx.db.label.findFirst({
      where: { organizationId: input.organizationId, name: { equals: input.name, mode: "insensitive" } },
    });
    if (existing) return existing; // same name: reuse instead of duplicating
    return ctx.db.label.create({
      data: { organizationId: input.organizationId, name: input.name, color: input.color },
    });
  }),

  update: protectedProcedure.input(updateLabelSchema).mutation(async ({ ctx, input }) => {
    const label = await ctx.db.label.findUnique({ where: { id: input.labelId } });
    if (!label) throw new TRPCError({ code: "NOT_FOUND" });
    await assertAdmin(ctx.db, label.organizationId, ctx.userId);
    return ctx.db.label.update({ where: { id: label.id }, data: { name: input.name, color: input.color } });
  }),

  delete: protectedProcedure.input(deleteLabelSchema).mutation(async ({ ctx, input }) => {
    const label = await ctx.db.label.findUnique({ where: { id: input.labelId } });
    if (!label) throw new TRPCError({ code: "NOT_FOUND" });
    await assertAdmin(ctx.db, label.organizationId, ctx.userId);
    await ctx.db.label.delete({ where: { id: label.id } });
    return { success: true };
  }),
});
