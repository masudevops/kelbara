import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import { dashboardOverviewSchema } from "@/schemas/dashboard.schema";
import { getBlockedSince } from "../services/card.service";
import { addDays, dayStart, isPlausibleToday, sumCounts, type BoardCounts } from "@/lib/dashboard-metrics";

const UPCOMING_DAYS = 7;
const LIST_LIMIT = 6;
const ACTIVITY_LIMIT = 12;

/// Workspace dashboard (roadmap 1.2), in one round trip. Counts are
/// aggregated in Postgres, not by loading every card. Everything runs
/// through ctx.db, so RLS scopes it to the caller's workspaces on top of
/// the explicit organizationId filter.
///
/// Definitions (task = non-archived card on a non-deleted board):
/// - open / closed: not in / in a done column (no column names involved)
/// - completed / cancelled: closed, by workflow category (roadmap 2.3); a
///   done column nobody has categorised counts as completed
/// - not started / in progress / in review: open, by workflow category
/// - blocked: open and flagged blocked
/// - overdue: open and due before the viewer's today
/// Blocked and overdue overlap: a task can be both.
export const dashboardRouter = router({
  overview: protectedProcedure.input(dashboardOverviewSchema).query(async ({ ctx, input }) => {
    const { organizationId, today } = input;
    if (!isPlausibleToday(today)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Your device's date looks wrong. Check it and reload." });
    }
    const todayStart = dayStart(today);
    const upcomingEnd = dayStart(addDays(today, UPCOMING_DAYS + 1));

    const liveCard = {
      organizationId,
      archivedAt: null,
      board: { archivedAt: null },
    } satisfies Prisma.CardWhereInput;
    const openCard = { ...liveCard, column: { isDoneColumn: false } } satisfies Prisma.CardWhereInput;
    const listSelect = {
      id: true,
      title: true,
      boardId: true,
      dueDate: true,
      priority: true,
      isBlocked: true,
      blockedReason: true,
      board: { select: { name: true } },
      assignees: { select: { user: { select: { fullName: true, email: true } }, contact: { select: { name: true } } } },
    } satisfies Prisma.CardSelect;

    const [boards, counts, upcoming, overdue, blocked, unassigned, awaitingSignoff, unassignedCount, awaitingCount, activity] =
      await Promise.all([
        ctx.db.board.findMany({
          where: { organizationId, archivedAt: null },
          select: {
            id: true,
            name: true,
            columns: {
              select: { id: true, name: true, isDoneColumn: true, category: true, requiresApproval: true },
              orderBy: { position: "asc" },
            },
          },
          orderBy: { name: "asc" },
        }),
        ctx.db.$queryRaw<
          {
            board_id: string;
            total: bigint;
            closed: bigint;
            cancelled: bigint;
            not_started: bigint;
            in_progress: bigint;
            in_review: bigint;
            blocked: bigint;
            overdue: bigint;
          }[]
        >(Prisma.sql`
          select c.board_id,
                 count(*) as total,
                 count(*) filter (where col.is_done_column) as closed,
                 count(*) filter (where col.is_done_column and col.category = 'CANCELLED') as cancelled,
                 count(*) filter (where not col.is_done_column and col.category = 'NOT_STARTED') as not_started,
                 count(*) filter (where not col.is_done_column and col.category = 'IN_PROGRESS') as in_progress,
                 count(*) filter (where not col.is_done_column and col.category = 'IN_REVIEW') as in_review,
                 count(*) filter (where not col.is_done_column and c.is_blocked) as blocked,
                 count(*) filter (where not col.is_done_column and c.due_date < ${todayStart}) as overdue
            from cards c
            join columns col on col.id = c.column_id
            join boards b on b.id = c.board_id and b.archived_at is null
           where c.organization_id = ${organizationId}
             and c.archived_at is null
           group by c.board_id`),
        ctx.db.card.findMany({
          where: { ...openCard, dueDate: { gte: todayStart, lt: upcomingEnd } },
          select: listSelect,
          orderBy: [{ dueDate: "asc" }, { title: "asc" }],
          take: LIST_LIMIT * 2,
        }),
        ctx.db.card.findMany({
          where: { ...openCard, dueDate: { lt: todayStart } },
          select: listSelect,
          orderBy: [{ dueDate: "asc" }, { title: "asc" }],
          take: LIST_LIMIT,
        }),
        ctx.db.card.findMany({
          where: { ...openCard, isBlocked: true },
          select: listSelect,
          orderBy: { updatedAt: "desc" },
          take: LIST_LIMIT,
        }),
        ctx.db.card.findMany({
          where: { ...openCard, assignees: { none: {} } },
          select: listSelect,
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
          take: LIST_LIMIT,
        }),
        ctx.db.card.findMany({
          where: { ...openCard, approverId: { not: null }, approvedAt: null },
          select: { ...listSelect, approver: { select: { fullName: true, email: true } } },
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
          take: LIST_LIMIT,
        }),
        ctx.db.card.count({ where: { ...openCard, assignees: { none: {} } } }),
        ctx.db.card.count({ where: { ...openCard, approverId: { not: null }, approvedAt: null } }),
        ctx.db.auditLog.findMany({
          where: {
            organizationId,
            card: { is: { archivedAt: null, board: { archivedAt: null } } },
          },
          select: {
            id: true,
            action: true,
            metadata: true,
            createdAt: true,
            actor: { select: { fullName: true, email: true } },
            card: { select: { id: true, title: true, boardId: true, board: { select: { name: true } } } },
          },
          orderBy: { createdAt: "desc" },
          take: ACTIVITY_LIMIT,
        }),
      ]);

    const countsByBoard = new Map(counts.map((r) => [r.board_id, r]));
    const boardRows = boards.map((board) => {
      const row = countsByBoard.get(board.id);
      const total = Number(row?.total ?? 0);
      const closed = Number(row?.closed ?? 0);
      const cancelled = Number(row?.cancelled ?? 0);
      const boardCounts: BoardCounts = {
        total,
        completed: closed - cancelled,
        cancelled,
        open: total - closed,
        notStarted: Number(row?.not_started ?? 0),
        inProgress: Number(row?.in_progress ?? 0),
        inReview: Number(row?.in_review ?? 0),
        blocked: Number(row?.blocked ?? 0),
        overdue: Number(row?.overdue ?? 0),
      };
      return {
        id: board.id,
        name: board.name,
        columns: board.columns,
        hasDoneColumn: board.columns.some((c) => c.isDoneColumn && c.category !== "CANCELLED"),
        ...boardCounts,
      };
    });

    const blockedSince = await getBlockedSince(
      ctx.db,
      blocked.map((c) => c.id),
    );

    return {
      today,
      totals: sumCounts(boardRows),
      boards: boardRows,
      upcoming,
      attention: {
        overdue: { count: boardRows.reduce((n, b) => n + b.overdue, 0), items: overdue },
        blocked: {
          count: boardRows.reduce((n, b) => n + b.blocked, 0),
          items: blocked.map((c) => ({ ...c, blockedSince: blockedSince.get(c.id) ?? null })),
        },
        unassigned: { count: unassignedCount, items: unassigned },
        awaitingSignoff: { count: awaitingCount, items: awaitingSignoff },
      },
      activity,
    };
  }),
});
