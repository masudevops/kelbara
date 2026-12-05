import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  listWorkstreamsSchema,
  createWorkstreamSchema,
  updateWorkstreamSchema,
  deleteWorkstreamSchema,
  reorderWorkstreamsSchema,
} from "@/schemas/workstream.schema";
import { requireBoardAccess } from "../board-access";

const DUPLICATE = "A workstream with that name already exists on this board.";

function isUniqueNameViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/// Workstreams (roadmap 2.3): board setup like card types. Anyone who can
/// read the board sees them; changes need configure access (RLS 017 agrees).
export const workstreamRouter = router({
  list: protectedProcedure.input(listWorkstreamsSchema).query(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "read");
    return ctx.db.workstream.findMany({
      where: { boardId: input.boardId },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
  }),

  create: protectedProcedure.input(createWorkstreamSchema).mutation(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "configure");
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId }, select: { organizationId: true } });
    if (!board) throw new TRPCError({ code: "NOT_FOUND" });
    const last = await ctx.db.workstream.aggregate({ where: { boardId: input.boardId }, _max: { position: true } });
    try {
      return await ctx.db.workstream.create({
        data: {
          organizationId: board.organizationId,
          boardId: input.boardId,
          name: input.name,
          color: input.color,
          position: (last._max.position ?? -1) + 1,
        },
      });
    } catch (err) {
      if (isUniqueNameViolation(err)) throw new TRPCError({ code: "BAD_REQUEST", message: DUPLICATE });
      throw err;
    }
  }),

  update: protectedProcedure.input(updateWorkstreamSchema).mutation(async ({ ctx, input }) => {
    const { workstreamId, ...fields } = input;
    const workstream = await ctx.db.workstream.findUnique({ where: { id: workstreamId }, select: { boardId: true } });
    if (!workstream) throw new TRPCError({ code: "NOT_FOUND" });
    await requireBoardAccess(ctx.db, workstream.boardId, ctx.userId, "configure");
    try {
      return await ctx.db.workstream.update({ where: { id: workstreamId }, data: fields });
    } catch (err) {
      if (isUniqueNameViolation(err)) throw new TRPCError({ code: "BAD_REQUEST", message: DUPLICATE });
      throw err;
    }
  }),

  reorder: protectedProcedure.input(reorderWorkstreamsSchema).mutation(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "configure");
    const existing = await ctx.db.workstream.findMany({ where: { boardId: input.boardId }, select: { id: true } });
    const ids = new Set(existing.map((w) => w.id));
    if (input.workstreamIds.length !== ids.size || new Set(input.workstreamIds).size !== ids.size || !input.workstreamIds.every((id) => ids.has(id))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The workstreams changed. Refresh and try again." });
    }
    for (const [position, id] of input.workstreamIds.entries()) {
      await ctx.db.workstream.update({ where: { id }, data: { position } });
    }
    return { ok: true };
  }),

  delete: protectedProcedure.input(deleteWorkstreamSchema).mutation(async ({ ctx, input }) => {
    const workstream = await ctx.db.workstream.findUnique({ where: { id: input.workstreamId }, select: { boardId: true } });
    if (!workstream) throw new TRPCError({ code: "NOT_FOUND" });
    await requireBoardAccess(ctx.db, workstream.boardId, ctx.userId, "configure");
    // cards.workstream_id is ON DELETE SET NULL: its tasks just lose it.
    await ctx.db.workstream.delete({ where: { id: input.workstreamId } });
    return { ok: true };
  }),
});
