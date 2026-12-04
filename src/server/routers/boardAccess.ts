import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  boardAccessGetSchema,
  boardAccessMemberSchema,
  boardAccessRemoveSchema,
  boardAccessVisibilitySchema,
} from "@/schemas/boardAccess.schema";
import { requireBoardAccess } from "../board-access";
import { writeAuditLog } from "../services/audit.service";

/// Board visibility and board members (roadmap S3/M8). Everything that
/// changes access needs "manage" (board MANAGER or workspace admin) and is
/// audited. Board members must be active members of the board's workspace,
/// and workspace admins never need a row (they always manage every board),
/// so a manager can't grant workspace-level privileges or bring in outsiders.
export const boardAccessRouter = router({
  get: protectedProcedure.input(boardAccessGetSchema).query(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "read");
    const [members, admins] = await Promise.all([
      ctx.db.boardMember.findMany({
        where: { boardId: input.boardId },
        select: { userId: true, role: true, user: { select: { email: true, fullName: true } } },
        orderBy: { createdAt: "asc" },
      }),
      ctx.db.membership.findMany({
        where: { organizationId: access.organizationId, role: "ADMIN", status: "ACTIVE" },
        select: { userId: true, user: { select: { email: true, fullName: true } } },
      }),
    ]);
    return {
      visibility: access.visibility,
      myRole: access.role,
      canManage: access.canManage,
      members,
      admins,
    };
  }),

  setVisibility: protectedProcedure.input(boardAccessVisibilitySchema).mutation(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");
    if (access.visibility === input.visibility) return { changed: false };
    await ctx.db.board.update({ where: { id: input.boardId }, data: { visibility: input.visibility } });
    if (input.visibility === "RESTRICTED") {
      // Older board-level history (board and column events written before
      // they carried a board) moves inside the board's access boundary too.
      const columnIds = (await ctx.db.column.findMany({ where: { boardId: input.boardId }, select: { id: true } })).map(
        (c) => c.id,
      );
      await ctx.db.auditLog.updateMany({
        where: {
          organizationId: access.organizationId,
          boardId: null,
          cardId: null,
          OR: [
            { entityType: "board", entityId: input.boardId },
            { entityType: "column", entityId: { in: columnIds } },
            // Cards deleted before deletions carried a board record it here.
            { action: "CARD_DELETED", metadata: { path: ["boardId"], equals: input.boardId } },
          ],
        },
        data: { boardId: input.boardId },
      });
    }
    await writeAuditLog(ctx.db, {
      organizationId: access.organizationId,
      actorId: ctx.userId,
      action: "BOARD_ACCESS_CHANGED",
      entityType: "board",
      entityId: input.boardId,
      boardId: input.boardId,
      metadata: { visibility: input.visibility },
    });
    return { changed: true };
  }),

  setMember: protectedProcedure.input(boardAccessMemberSchema).mutation(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");
    const membership = await ctx.db.membership.findFirst({
      where: { organizationId: access.organizationId, userId: input.userId, status: "ACTIVE" },
      select: { role: true },
    });
    if (!membership) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Only members of this workspace can be added to a board." });
    }
    if (membership.role === "ADMIN") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Workspace admins already manage every board." });
    }
    await ctx.db.boardMember.upsert({
      where: { boardId_userId: { boardId: input.boardId, userId: input.userId } },
      update: { role: input.role },
      create: { organizationId: access.organizationId, boardId: input.boardId, userId: input.userId, role: input.role },
    });
    await writeAuditLog(ctx.db, {
      organizationId: access.organizationId,
      actorId: ctx.userId,
      action: "BOARD_ACCESS_CHANGED",
      entityType: "board",
      entityId: input.boardId,
      boardId: input.boardId,
      metadata: { member: input.userId, role: input.role },
    });
    return { success: true };
  }),

  removeMember: protectedProcedure.input(boardAccessRemoveSchema).mutation(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");
    await ctx.db.boardMember.deleteMany({ where: { boardId: input.boardId, userId: input.userId } });
    await writeAuditLog(ctx.db, {
      organizationId: access.organizationId,
      actorId: ctx.userId,
      action: "BOARD_ACCESS_CHANGED",
      entityType: "board",
      entityId: input.boardId,
      boardId: input.boardId,
      metadata: { member: input.userId, role: null },
    });
    return { success: true };
  }),
});
