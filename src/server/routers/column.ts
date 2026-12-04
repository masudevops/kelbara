import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  createColumnSchema,
  updateColumnSchema,
  reorderColumnSchema,
  deleteColumnSchema,
} from "@/schemas/column.schema";
import {
  createColumn,
  updateColumn,
  reorderColumn,
  deleteColumn,
} from "../services/column.service";
import { assertAdmin } from "../permissions";

export const columnRouter = router({
  create: protectedProcedure.input(createColumnSchema).mutation(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    return createColumn(ctx.db, {
      organizationId: board.organizationId,
      actorId: ctx.userId,
      boardId: input.boardId,
      name: input.name,
    });
  }),

  update: protectedProcedure.input(updateColumnSchema).mutation(async ({ ctx, input }) => {
    const column = await ctx.db.column.findUnique({ where: { id: input.columnId } });
    if (!column) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    // The sign-off gate (Epic 16) is only meaningful if a member can't
    // just switch it off to get a card through.
    if (input.requiresApproval !== undefined) {
      await assertAdmin(ctx.db, column.organizationId, ctx.userId);
    }

    return updateColumn(ctx.db, {
      organizationId: column.organizationId,
      actorId: ctx.userId,
      columnId: input.columnId,
      name: input.name,
      isDoneColumn: input.isDoneColumn,
      isBlockedColumn: input.isBlockedColumn,
      requiresApproval: input.requiresApproval,
    });
  }),

  reorder: protectedProcedure.input(reorderColumnSchema).mutation(async ({ ctx, input }) => {
    const column = await ctx.db.column.findUnique({ where: { id: input.columnId } });
    if (!column) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    return reorderColumn(ctx.db, {
      organizationId: column.organizationId,
      actorId: ctx.userId,
      columnId: input.columnId,
      beforePosition: input.beforePosition,
      afterPosition: input.afterPosition,
    });
  }),

  delete: protectedProcedure.input(deleteColumnSchema).mutation(async ({ ctx, input }) => {
    const column = await ctx.db.column.findUnique({
      where: { id: input.columnId },
      include: { _count: { select: { cards: true } } },
    });
    if (!column) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    if (column._count.cards > 0) {
      // Archived cards still live in their column (restore puts them back
      // there), so say so instead of pointing at an empty-looking column.
      const archived = await ctx.db.card.count({ where: { columnId: column.id, archivedAt: { not: null } } });
      throw new TRPCError({
        code: "BAD_REQUEST",
        message:
          archived === column._count.cards
            ? `This column still holds ${archived} archived card${archived === 1 ? "" : "s"}. Restore or permanently delete them (board settings → Archived cards) before deleting the column.`
            : "Move or delete this column's cards before deleting the column.",
      });
    }

    await deleteColumn(ctx.db, {
      organizationId: column.organizationId,
      actorId: ctx.userId,
      columnId: input.columnId,
    });

    return { success: true };
  }),
});
