import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  createCardSchema,
  addSubtaskSchema,
  updateCardSchema,
  moveCardSchema,
  toggleBlockedSchema,
  setCardLabelsSchema,
  setCardAssigneesSchema,
  cardByIdSchema,
  deleteCardSchema,
  listCardsByBoardSchema,
  listAssignedToMeSchema,
  setCardApproverSchema,
  setCardOwnerSchema,
  importCardsSchema,
  approveCardSchema,
  setCardArchivedSchema,
  listArchivedCardsSchema,
  cleanupDeletedCardFilesSchema,
} from "@/schemas/card.schema";
import {
  createCard,
  updateCard,
  moveCard,
  toggleBlocked,
  deleteCard,
  setCardLabels,
  setCardAssignees,
  setCardApprover,
  setCardOwner,
  importCards,
  setCardApproval,
  setCardArchived,
  loadWritableCard,
  getBlockedSince,
  cleanupDeletedCardFiles,
  listPendingFileCleanups,
} from "../services/card.service";
import { runEventAutomations } from "../services/automation.service";
import {
  notifyCardAssigned,
  notifyApprovalRequested,
  notifyCardApproved,
} from "../services/notification.service";
import { assertAdmin } from "../permissions";
import { canUserReadBoard, getBoardAccess, requireBoardAccess } from "../board-access";
import { resolveImportRows } from "@/lib/csvImport";

const cardInclude = {
  cardType: true,
  workstream: { select: { id: true, name: true, color: true } },
  assignees: { include: { user: true, contact: true } },
  owner: { select: { id: true, fullName: true, email: true } },
  // Roadmap 2.5: what this task waits on (RLS hides blockers on boards the
  // viewer can't read).
  dependsOn: {
    where: { type: "BLOCKS" as const },
    select: {
      blocker: { select: { id: true, key: true, title: true, archivedAt: true, column: { select: { isDoneColumn: true } } } },
    },
  },
  labels: { include: { label: true } },
  checklistItems: { orderBy: { position: "asc" as const } },
  _count: { select: { comments: true, attachments: true } },
  column: { select: { name: true, isDoneColumn: true } },
  parent: { select: { id: true, title: true, archivedAt: true } },
  blockedByCard: { select: { id: true, title: true, archivedAt: true } },
  children: {
    where: { archivedAt: null },
    select: { id: true, key: true, title: true, isBlocked: true, column: { select: { name: true, isDoneColumn: true } } },
    orderBy: { createdAt: "asc" as const },
  },
};

export const cardRouter = router({
  listByBoard: protectedProcedure.input(listCardsByBoardSchema).query(({ ctx, input }) =>
    ctx.db.card.findMany({
      where: { boardId: input.boardId, archivedAt: null },
      include: cardInclude,
      orderBy: { position: "asc" },
    }),
  ),

  /// Cross-board: everything assigned to the caller in this workspace,
  /// for the "My Work" view. RLS still scopes this to orgs the caller
  /// actually belongs to regardless of what organizationId is passed —
  /// "I'm one of the assignees" (via CardAssignee) narrows it to "mine"
  /// on top of that; a card with several assignees shows up once for
  /// each of them, not just for a single "primary" one.
  /// `isOwner` marks the tasks the caller is responsible for (roadmap 2.4).
  /// Roadmap 2.7: also tasks waiting on the caller's sign-off (even if not
  /// assigned), and when each closed task reached its closed column.
  listAssignedToMe: protectedProcedure.input(listAssignedToMeSchema).query(async ({ ctx, input }) => {
    const cards = await ctx.db.card.findMany({
      where: {
        organizationId: input.organizationId,
        archivedAt: null,
        board: { archivedAt: null },
        OR: [
          { assignees: { some: { userId: ctx.userId } } },
          { approverId: ctx.userId, approvedAt: null, column: { isDoneColumn: false } },
        ],
      },
      include: {
        board: { select: { id: true, name: true } },
        column: { select: { name: true, isDoneColumn: true, category: true } },
        cardType: { select: { name: true, color: true } },
        workstream: { select: { id: true, name: true, color: true } },
        assignees: { where: { userId: ctx.userId }, select: { userId: true } },
      },
      orderBy: { dueDate: "asc" },
    });
    // A closed task's last move was into its closed column.
    const closedIds = cards.filter((c) => c.column.isDoneColumn).map((c) => c.id);
    const lastMoves = closedIds.length
      ? await ctx.db.auditLog.groupBy({
          by: ["cardId"],
          where: { cardId: { in: closedIds }, action: "CARD_MOVED" },
          _max: { createdAt: true },
        })
      : [];
    const movedAt = new Map(lastMoves.map((m) => [m.cardId, m._max.createdAt]));
    return cards.map(({ assignees, ...card }) => ({
      ...card,
      isOwner: card.ownerId === ctx.userId,
      isAssignee: assignees.length > 0,
      awaitingMySignoff: card.approverId === ctx.userId && !card.approvedAt && !card.column.isDoneColumn,
      completedAt: card.column.isDoneColumn ? (movedAt.get(card.id) ?? card.createdAt) : null,
    }));
  }),

  byId: protectedProcedure.input(cardByIdSchema).query(async ({ ctx, input }) => {
    const card = await ctx.db.card.findUnique({
      where: { id: input.cardId },
      include: cardInclude,
    });
    if (!card) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    const blockedSince = card.isBlocked ? ((await getBlockedSince(ctx.db, [card.id])).get(card.id) ?? null) : null;
    return { ...card, blockedSince };
  }),

  /// The board's archive, newest first, for restore / permanent delete.
  listArchived: protectedProcedure.input(listArchivedCardsSchema).query(({ ctx, input }) =>
    ctx.db.card.findMany({
      where: { boardId: input.boardId, archivedAt: { not: null } },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        column: { select: { name: true } },
        cardType: { select: { name: true, color: true } },
      },
      orderBy: { archivedAt: "desc" },
    }),
  ),

  create: protectedProcedure.input(createCardSchema).mutation(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    if (board.archivedAt) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This board has been deleted." });
    }
    await requireBoardAccess(ctx.db, board.id, ctx.userId, "edit");

    return createCard(ctx.db, {
      organizationId: board.organizationId,
      actorId: ctx.userId,
      boardId: input.boardId,
      columnId: input.columnId,
      title: input.title,
      cardTypeId: input.cardTypeId,
      priority: input.priority,
    });
  }),

  /// A new task under `parentCardId` (roadmap 2.6): same board, first open
  /// column (not done, no sign-off), and the parent's workstream. Needs edit
  /// access, like any new task.
  addSubtask: protectedProcedure.input(addSubtaskSchema).mutation(async ({ ctx, input }) => {
    const parent = await loadWritableCard(ctx.db, input.parentCardId, ctx.userId);
    const columns = await ctx.db.column.findMany({
      where: { boardId: parent.boardId },
      orderBy: { position: "asc" },
      select: { id: true, isDoneColumn: true, requiresApproval: true },
    });
    const column = columns.find((c) => !c.isDoneColumn && !c.requiresApproval);
    if (!column) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "This board has no open column for a new task." });
    }
    return createCard(ctx.db, {
      organizationId: parent.organizationId,
      actorId: ctx.userId,
      boardId: parent.boardId,
      columnId: column.id,
      title: input.title,
      parentCardId: parent.id,
      workstreamId: parent.workstreamId,
    });
  }),

  /// CSV import (roadmap 2.8). Needs edit access to the board. People can be
  /// owners/assignees only if they can see the board; statuses, types and
  /// labels must already exist. With dryRun (or any error) nothing is written.
  importCsv: protectedProcedure.input(importCardsSchema).mutation(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board) throw new TRPCError({ code: "NOT_FOUND" });
    if (board.archivedAt) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This board has been deleted." });
    }
    await requireBoardAccess(ctx.db, board.id, ctx.userId, "edit");

    const [columns, cardTypes, workstreams, labels, memberships, contacts] = await Promise.all([
      ctx.db.column.findMany({ where: { boardId: board.id }, orderBy: { position: "asc" } }),
      ctx.db.cardType.findMany({ where: { boardId: board.id }, select: { id: true, name: true } }),
      ctx.db.workstream.findMany({ where: { boardId: board.id }, select: { id: true, name: true } }),
      ctx.db.label.findMany({ where: { organizationId: board.organizationId }, select: { id: true, name: true } }),
      ctx.db.membership.findMany({
        where: { organizationId: board.organizationId, status: "ACTIVE" },
        select: { userId: true, user: { select: { email: true, fullName: true } } },
      }),
      ctx.db.contact.findMany({ where: { organizationId: board.organizationId }, select: { id: true, name: true } }),
    ]);
    const people = [];
    for (const m of memberships) {
      if (await canUserReadBoard(ctx.db, m.userId, board.id)) {
        people.push({ userId: m.userId, email: m.user.email, fullName: m.user.fullName });
      }
    }

    const { drafts, errors } = resolveImportRows(input.rows, { columns, cardTypes, workstreams, labels, people, contacts });
    if (input.dryRun || errors.length > 0) {
      return { valid: drafts.length, errors, created: [] as { id: string; key: string }[] };
    }
    const created = await importCards(ctx.db, {
      organizationId: board.organizationId,
      actorId: ctx.userId,
      boardId: board.id,
      drafts,
    });
    return { valid: drafts.length, errors, created };
  }),

  update: protectedProcedure.input(updateCardSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    const { cardId, ...fields } = input;
    return updateCard(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId,
      boardId: card.boardId,
      ...fields,
    });
  }),

  move: protectedProcedure.input(moveCardSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    const updated = await moveCard(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      columnId: input.columnId,
      beforePosition: input.beforePosition,
      afterPosition: input.afterPosition,
    });

    if (card.columnId !== input.columnId) {
      await runEventAutomations(ctx.db, {
        trigger: "COLUMN_ENTERED",
        organizationId: card.organizationId,
        boardId: card.boardId,
        cardId: input.cardId,
        actorId: ctx.userId,
        columnId: input.columnId,
      });
    }

    // Roadmap 2.5: finishing a task that still waits on open tasks is
    // allowed, but the caller is told so it can warn.
    let openBlockers = 0;
    if (card.columnId !== input.columnId) {
      const target = await ctx.db.column.findUnique({ where: { id: input.columnId }, select: { isDoneColumn: true } });
      if (target?.isDoneColumn) {
        openBlockers = await ctx.db.cardDependency.count({
          where: {
            blockedCardId: input.cardId,
            type: "BLOCKS",
            blocker: { archivedAt: null, column: { isDoneColumn: false } },
          },
        });
      }
    }

    return { ...updated, openBlockers };
  }),

  toggleBlocked: protectedProcedure.input(toggleBlockedSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    return toggleBlocked(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      boardId: card.boardId,
      isBlocked: input.isBlocked,
      blockedReason: input.blockedReason,
      blockedByCardId: input.blockedByCardId,
    });
  }),

  setAssignees: protectedProcedure.input(setCardAssigneesSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);
    // Only people who can see this board can be assigned on it.
    for (const { userId } of input.assignees) {
      if (userId && !(await canUserReadBoard(ctx.db, userId, card.boardId))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That person doesn't have access to this board." });
      }
    }

    const { addedUserIds } = await setCardAssignees(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      assignees: input.assignees,
    });

    for (const userId of addedUserIds) {
      await notifyCardAssigned(ctx.db, { cardId: input.cardId, assigneeId: userId, actorId: ctx.userId });
    }
    if (addedUserIds.length > 0) {
      await runEventAutomations(ctx.db, {
        trigger: "CARD_ASSIGNED",
        organizationId: card.organizationId,
        boardId: card.boardId,
        cardId: input.cardId,
        actorId: ctx.userId,
      });
    }

    return { success: true };
  }),

  /// Responsible owner (roadmap 2.4): anyone who can edit the task can
  /// choose one, from people who can see the board.
  setOwner: protectedProcedure.input(setCardOwnerSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);
    if (input.ownerId) {
      const membership = await ctx.db.membership.findFirst({
        where: { organizationId: card.organizationId, userId: input.ownerId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!membership || !(await canUserReadBoard(ctx.db, input.ownerId, card.boardId))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That person doesn't have access to this board." });
      }
    }
    const { assigned, changed } = await setCardOwner(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      ownerId: input.ownerId,
    });
    if (assigned && input.ownerId) {
      await notifyCardAssigned(ctx.db, { cardId: input.cardId, assigneeId: input.ownerId, actorId: ctx.userId });
      await runEventAutomations(ctx.db, {
        trigger: "CARD_ASSIGNED",
        organizationId: card.organizationId,
        boardId: card.boardId,
        cardId: input.cardId,
        actorId: ctx.userId,
      });
    }
    return { success: true, changed };
  }),

  setLabels: protectedProcedure.input(setCardLabelsSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    await setCardLabels(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      labelIds: input.labelIds,
    });

    return { success: true };
  }),

  /// Sign-off workflow (Epic 16). Admin-only: if anyone could name
  /// themselves approver, the gate would mean nothing.
  setApprover: protectedProcedure.input(setCardApproverSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);
    await assertAdmin(ctx.db, card.organizationId, ctx.userId);

    if (input.approverId) {
      const membership = await ctx.db.membership.findFirst({
        where: { organizationId: card.organizationId, userId: input.approverId, status: "ACTIVE" },
      });
      if (!membership) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The approver must be a member of this workspace." });
      }
      const approverAccess = await getBoardAccess(ctx.db, card.boardId, input.approverId);
      if (!approverAccess?.canEdit) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The approver needs edit access to this board." });
      }
    }

    const { changed } = await setCardApprover(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      approverId: input.approverId,
    });
    if (changed && input.approverId) {
      await notifyApprovalRequested(ctx.db, { cardId: input.cardId, approverId: input.approverId, actorId: ctx.userId });
    }
    return { success: true };
  }),

  approve: protectedProcedure.input(approveCardSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    const { changed } = await setCardApproval(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      approved: input.approved,
    });
    if (changed && input.approved) {
      await notifyCardApproved(ctx.db, { cardId: input.cardId, approverId: ctx.userId });
    }
    return { success: true };
  }),

  /// Archive / restore: any active member (board-level roles are M8).
  setArchived: protectedProcedure.input(setCardArchivedSchema).mutation(async ({ ctx, input }) => {
    const card = await ctx.db.card.findUnique({ where: { id: input.cardId } });
    if (!card) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    await requireBoardAccess(ctx.db, card.boardId, ctx.userId, "edit");

    await setCardArchived(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
      archived: input.archived,
    });

    return { success: true };
  }),

  /// Permanent delete: org admins only, archived cards only. The client
  /// follows up with cleanupFiles({ auditLogId }) once this has committed.
  delete: protectedProcedure.input(deleteCardSchema).mutation(async ({ ctx, input }) => {
    const card = await ctx.db.card.findUnique({ where: { id: input.cardId } });
    if (!card) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    await assertAdmin(ctx.db, card.organizationId, ctx.userId);

    return deleteCard(ctx.db, {
      organizationId: card.organizationId,
      actorId: ctx.userId,
      cardId: input.cardId,
    });
  }),

  /// Removes a deleted card's attachment files (admin, idempotent, retryable).
  cleanupFiles: protectedProcedure.input(cleanupDeletedCardFilesSchema).mutation(async ({ ctx, input }) => {
    const entry = await ctx.db.auditLog.findUnique({ where: { id: input.auditLogId } });
    if (!entry) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    await assertAdmin(ctx.db, entry.organizationId, ctx.userId);
    return cleanupDeletedCardFiles(ctx.db, input.auditLogId);
  }),

  pendingFileCleanups: protectedProcedure.input(listArchivedCardsSchema).query(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "manage");
    return listPendingFileCleanups(ctx.db, input.boardId);
  }),
});
