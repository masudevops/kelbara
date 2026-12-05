import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, protectedProcedure } from "../trpc";
import { loadWritableCard } from "../services/card.service";
import { writeAuditLog } from "../services/audit.service";
import { requireBoardAccess } from "../board-access";
import { normalizeTaskKey } from "@/lib/taskKey";

const linkedCard = {
  id: true,
  key: true,
  title: true,
  boardId: true,
  archivedAt: true,
  board: { select: { name: true } },
  column: { select: { name: true, isDoneColumn: true } },
} as const;

/// Task dependencies (roadmap 2.5). RLS shows a dependency only to people who
/// can read both tasks' boards (prisma/rls/016), so everything here runs on
/// ctx.db and simply never sees the rest.
export const dependencyRouter = router({
  list: protectedProcedure.input(z.object({ cardId: z.string() })).query(async ({ ctx, input }) => {
    const card = await ctx.db.card.findUnique({ where: { id: input.cardId }, select: { boardId: true } });
    if (!card) throw new TRPCError({ code: "NOT_FOUND" });
    await requireBoardAccess(ctx.db, card.boardId, ctx.userId, "read");
    const rows = await ctx.db.cardDependency.findMany({
      where: { OR: [{ blockedCardId: input.cardId }, { blockerCardId: input.cardId }] },
      select: {
        id: true,
        type: true,
        blockerCardId: true,
        blockedCardId: true,
        blocker: { select: linkedCard },
        blocked: { select: linkedCard },
      },
      orderBy: { createdAt: "asc" },
    });
    return {
      /// Tasks this one waits on (they block it).
      waitingOn: rows
        .filter((d) => d.type === "BLOCKS" && d.blockedCardId === input.cardId)
        .map((d) => ({ id: d.id, card: d.blocker })),
      /// Tasks waiting on this one.
      blocking: rows
        .filter((d) => d.type === "BLOCKS" && d.blockerCardId === input.cardId)
        .map((d) => ({ id: d.id, card: d.blocked })),
      related: rows
        .filter((d) => d.type === "RELATES")
        .map((d) => ({ id: d.id, card: d.blockerCardId === input.cardId ? d.blocked : d.blocker })),
    };
  }),

  /// `cardId` gets a dependency on `otherKey` (a task ID such as "CON-012"):
  /// "waitsOn" = the other task blocks this one; "blocks" = this one blocks
  /// the other; "relates" = an informational link.
  add: protectedProcedure
    .input(
      z.object({
        cardId: z.string(),
        otherKey: z.string().trim().min(1).max(20),
        relation: z.enum(["waitsOn", "blocks", "relates"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);
      const otherKey = normalizeTaskKey(input.otherKey) ?? input.otherKey.toUpperCase();
      const other = await ctx.db.card.findFirst({
        where: { organizationId: card.organizationId, key: otherKey },
        select: { id: true, key: true, boardId: true, archivedAt: true },
      });
      // RLS hides tasks on boards the caller can't read: same answer as "no such task".
      if (!other) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `There's no task ${otherKey} you can see.` });
      }
      if (other.id === card.id) throw new TRPCError({ code: "BAD_REQUEST", message: "A task can't depend on itself." });
      if (other.archivedAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `${other.key} is archived. Restore it first.` });
      }
      const [blockerCardId, blockedCardId] = input.relation === "blocks" ? [card.id, other.id] : [other.id, card.id];
      // The blocked task's board needs edit access ("blocks" edits the other task).
      if (input.relation === "blocks") await loadWritableCard(ctx.db, other.id, ctx.userId);

      // One dependency change at a time per workspace, so two concurrent
      // requests can't each close half of a loop.
      await ctx.db.$executeRaw`select pg_advisory_xact_lock(hashtext(${"kelbara:deps:" + card.organizationId}))`;
      const existing = await ctx.db.cardDependency.findFirst({
        where: {
          OR: [
            { blockerCardId, blockedCardId },
            { blockerCardId: blockedCardId, blockedCardId: blockerCardId },
          ],
        },
        select: { id: true },
      });
      if (existing) throw new TRPCError({ code: "BAD_REQUEST", message: `These tasks are already linked.` });
      if (input.relation !== "relates") {
        const [{ cycle }] = await ctx.db.$queryRaw<{ cycle: boolean }[]>`
          select app.dependency_creates_cycle(${blockerCardId}, ${blockedCardId}) as cycle`;
        if (cycle) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "That would make a loop: the tasks would end up waiting on each other.",
          });
        }
      }

      const dependency = await ctx.db.cardDependency.create({
        data: {
          organizationId: card.organizationId,
          // Placeholders: the DB trigger sets both from the cards.
          boardId: card.boardId,
          blockerBoardId: card.boardId,
          blockerCardId,
          blockedCardId,
          type: input.relation === "relates" ? "RELATES" : "BLOCKS",
          createdById: ctx.userId,
        },
        select: { id: true },
      });
      await touch(ctx.db, [card.id, other.id]);
      await writeAuditLog(ctx.db, {
        organizationId: card.organizationId,
        actorId: ctx.userId,
        action: "CARD_UPDATED",
        entityType: "card",
        entityId: card.id,
        cardId: card.id,
        metadata: { dependencyAdded: { relation: input.relation, task: other.key } },
      });
      return dependency;
    }),

  remove: protectedProcedure.input(z.object({ dependencyId: z.string() })).mutation(async ({ ctx, input }) => {
    const dep = await ctx.db.cardDependency.findUnique({
      where: { id: input.dependencyId },
      select: { id: true, organizationId: true, boardId: true, blockerBoardId: true, blockerCardId: true, blockedCardId: true, blocker: { select: { key: true } }, blocked: { select: { key: true } } },
    });
    if (!dep) throw new TRPCError({ code: "NOT_FOUND" });
    // Either side's editors may unlink (RLS enforces the same).
    const blockedSide = await canEdit(ctx, dep.boardId);
    if (!blockedSide && !(await canEdit(ctx, dep.blockerBoardId))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "You have view-only access to these tasks." });
    }
    await ctx.db.cardDependency.delete({ where: { id: dep.id } });
    await touch(ctx.db, [dep.blockerCardId, dep.blockedCardId]);
    await writeAuditLog(ctx.db, {
      organizationId: dep.organizationId,
      actorId: ctx.userId,
      action: "CARD_UPDATED",
      entityType: "card",
      entityId: dep.blockedCardId,
      cardId: dep.blockedCardId,
      metadata: { dependencyRemoved: { blocker: dep.blocker.key, blocked: dep.blocked.key } },
    });
    return { success: true };
  }),
});

async function canEdit(ctx: { db: Parameters<typeof requireBoardAccess>[0]; userId: string }, boardId: string) {
  try {
    await requireBoardAccess(ctx.db, boardId, ctx.userId, "edit");
    return true;
  } catch {
    return false;
  }
}

/// Bumps updated_at so realtime subscribers on either board refetch.
async function touch(db: Parameters<typeof requireBoardAccess>[0], cardIds: string[]) {
  await db.card.updateMany({ where: { id: { in: cardIds } }, data: { updatedAt: new Date() } });
}
