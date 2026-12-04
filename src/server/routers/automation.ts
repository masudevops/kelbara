import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  listAutomationsSchema,
  createAutomationSchema,
  updateAutomationSchema,
  deleteAutomationSchema,
} from "@/schemas/automation.schema";
import { normalizeAutomation, validateAutomationShape } from "@/lib/automation-rules";
import { canUserReadBoard, requireBoardAccess } from "../board-access";

export const automationRouter = router({
  list: protectedProcedure.input(listAutomationsSchema).query(({ ctx, input }) =>
    ctx.db.automation.findMany({
      where: { boardId: input.boardId },
      include: {
        triggerColumn: { select: { id: true, name: true } },
        actionColumn: { select: { id: true, name: true } },
        actionLabel: { select: { id: true, name: true, color: true } },
        actionUser: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ),

  create: protectedProcedure.input(createAutomationSchema).mutation(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");

    const shapeError = validateAutomationShape(input);
    if (shapeError) {
      throw new TRPCError({ code: "BAD_REQUEST", message: shapeError });
    }
    const fields = normalizeAutomation(input);

    // Referenced rows must belong to this board / workspace — RLS already
    // stops cross-tenant ids, this stops cross-board ones.
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board || board.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    for (const columnId of [fields.triggerColumnId, fields.actionColumnId]) {
      if (!columnId) continue;
      const column = await ctx.db.column.findUnique({ where: { id: columnId } });
      if (!column || column.boardId !== input.boardId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That column isn't on this board." });
      }
    }
    if (fields.actionLabelId) {
      const label = await ctx.db.label.findUnique({ where: { id: fields.actionLabelId } });
      if (!label || label.organizationId !== input.organizationId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That label doesn't exist in this workspace." });
      }
    }
    if (fields.actionUserId) {
      const membership = await ctx.db.membership.findFirst({
        where: { organizationId: input.organizationId, userId: fields.actionUserId, status: "ACTIVE" },
      });
      if (!membership) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That person isn't a member of this workspace." });
      }
      if (!(await canUserReadBoard(ctx.db, fields.actionUserId, input.boardId))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That person doesn't have access to this board." });
      }
    }

    return ctx.db.automation.create({
      data: {
        organizationId: input.organizationId,
        boardId: input.boardId,
        name: input.name,
        ...fields,
      },
    });
  }),

  update: protectedProcedure.input(updateAutomationSchema).mutation(async ({ ctx, input }) => {
    const automation = await ctx.db.automation.findUnique({ where: { id: input.automationId } });
    if (!automation) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    await requireBoardAccess(ctx.db, automation.boardId, ctx.userId, "manage");

    return ctx.db.automation.update({
      where: { id: input.automationId },
      data: { enabled: input.enabled },
    });
  }),

  delete: protectedProcedure.input(deleteAutomationSchema).mutation(async ({ ctx, input }) => {
    const automation = await ctx.db.automation.findUnique({ where: { id: input.automationId } });
    if (!automation) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    await requireBoardAccess(ctx.db, automation.boardId, ctx.userId, "manage");

    await ctx.db.automation.delete({ where: { id: input.automationId } });
    return { ok: true };
  }),
});
