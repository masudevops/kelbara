import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  createBoardSchema,
  listBoardsSchema,
  boardByIdSchema,
  archiveBoardSchema,
  setKeyPrefixSchema,
  suggestPrefixSchema,
} from "@/schemas/board.schema";
import { createBoard, archiveBoard, suggestBoardPrefix } from "../services/board.service";
import { assertAdmin } from "../permissions";
import { getBoardAccess, requireBoardAccess } from "../board-access";

export const boardRouter = router({
  list: protectedProcedure.input(listBoardsSchema).query(({ ctx, input }) =>
    ctx.db.board.findMany({
      where: { organizationId: input.organizationId, archivedAt: null },
      // Columns let the sidebar's quick "New task" offer a starting column.
      include: {
        columns: {
          select: { id: true, name: true, isDoneColumn: true, category: true, requiresApproval: true },
          orderBy: { position: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ),

  byId: protectedProcedure.input(boardByIdSchema).query(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({
      where: { id: input.boardId },
      include: { columns: { orderBy: { position: "asc" } } },
    });

    if (!board) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    // The caller's own access, for read-only UI and settings visibility.
    const access = await getBoardAccess(ctx.db, board.id, ctx.userId);
    if (!access) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    return { ...board, access };
  }),

  create: protectedProcedure.input(createBoardSchema).mutation(({ ctx, input }) =>
    createBoard(ctx.db, {
      organizationId: input.organizationId,
      actorId: ctx.userId,
      name: input.name,
      description: input.description,
      templateId: input.templateId,
      templateKey: input.templateKey,
      choices: input.choices,
      keyPrefix: input.keyPrefix,
    }),
  ),

  /// The task-ID prefix a new board would get (roadmap 3.1).
  suggestPrefix: protectedProcedure.input(suggestPrefixSchema).query(async ({ ctx, input }) => {
    if (!input.hint) return { prefix: null };
    try {
      return { prefix: await suggestBoardPrefix(ctx.db, input.organizationId, input.hint) };
    } catch {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
  }),

  archive: protectedProcedure.input(archiveBoardSchema).mutation(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    await assertAdmin(ctx.db, board.organizationId, ctx.userId);

    return archiveBoard(ctx.db, {
      organizationId: board.organizationId,
      actorId: ctx.userId,
      boardId: input.boardId,
    });
  }),

  /// New tasks use the new prefix; existing task IDs never change. A prefix
  /// another board uses, or ever issued IDs under, isn't available.
  setKeyPrefix: protectedProcedure.input(setKeyPrefixSchema).mutation(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");
    const [taken, issued] = await Promise.all([
      ctx.db.board.findFirst({
        where: { organizationId: access.organizationId, keyPrefix: input.prefix, id: { not: input.boardId } },
        select: { id: true },
      }),
      ctx.db.$queryRaw<{ n: number }[]>`
        select count(*)::int as n from cards
        where organization_id = ${access.organizationId}
          and key like ${input.prefix + "-%"}
          and board_id <> ${input.boardId}`,
    ]);
    if (taken || (issued[0]?.n ?? 0) > 0) {
      throw new TRPCError({ code: "CONFLICT", message: `${input.prefix} is already used in this workspace.` });
    }
    return ctx.db.board.update({ where: { id: input.boardId }, data: { keyPrefix: input.prefix } });
  }),
});
