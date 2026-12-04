import type { Automation, Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { writeAuditLog } from "./audit.service";
import { moveCard } from "./card.service";
import { canUserReadBoard } from "../board-access";
import { notifyAutomationTriggered, notifyCardAssigned } from "./notification.service";

/// Runs a board's enabled automations for one event-driven trigger
/// (Epic 17). CARD_OVERDUE isn't here — the daily cron applies those
/// (prisma/rls/012_automation_runs.sql).
///
/// No chaining, by design: actions call the services directly, never
/// back through this function, so a "move to Done" action can't set off
/// Done's own automations (and two automations can't ping-pong forever).
export async function runEventAutomations(
  db: Prisma.TransactionClient,
  event: {
    trigger: "COLUMN_ENTERED" | "CARD_ASSIGNED";
    organizationId: string;
    boardId: string;
    cardId: string;
    actorId: string;
    /// COLUMN_ENTERED only: the column the card just moved into.
    columnId?: string;
  },
) {
  // Callers already refuse writes to archived cards (loadWritableCard);
  // this keeps any future caller from acting on one behind the scenes.
  const card = await db.card.findUnique({
    where: { id: event.cardId },
    select: { archivedAt: true, board: { select: { archivedAt: true } } },
  });
  if (!card || card.archivedAt || card.board.archivedAt) return;

  const automations = await db.automation.findMany({
    where: {
      boardId: event.boardId,
      enabled: true,
      trigger: event.trigger,
      ...(event.trigger === "COLUMN_ENTERED" ? { triggerColumnId: event.columnId } : {}),
    },
    orderBy: { createdAt: "asc" },
  });

  for (const automation of automations) {
    await applyAction(db, automation, event);
  }
}

async function applyAction(
  db: Prisma.TransactionClient,
  automation: Automation,
  event: { organizationId: string; cardId: string; actorId: string },
) {
  const metadata = { automationId: automation.id, automationName: automation.name };

  switch (automation.action) {
    case "NOTIFY_ASSIGNEE":
      await notifyAutomationTriggered(db, {
        cardId: event.cardId,
        automationName: automation.name,
        movedById: event.actorId,
      });
      return;

    case "MOVE_TO_COLUMN": {
      if (!automation.actionColumnId) return;
      const [card, last] = await Promise.all([
        db.card.findUnique({ where: { id: event.cardId } }),
        db.card.findFirst({ where: { columnId: automation.actionColumnId }, orderBy: { position: "desc" } }),
      ]);
      if (!card || card.columnId === automation.actionColumnId) return;
      try {
        await moveCard(db, {
          organizationId: event.organizationId,
          actorId: event.actorId,
          cardId: event.cardId,
          columnId: automation.actionColumnId,
          beforePosition: last?.position ?? null,
          afterPosition: null,
        });
      } catch (err) {
        // The sign-off gate (Epic 16) binds automations too: an
        // unapproved card just stays put rather than failing the
        // user's own action that triggered this.
        if (err instanceof TRPCError && err.code === "PRECONDITION_FAILED") return;
        throw err;
      }
      return;
    }

    case "ADD_LABEL": {
      if (!automation.actionLabelId) return;
      // Same row lock as setCardLabels, so this can't interleave with a
      // concurrent "replace all labels" save on the same card.
      await db.$queryRaw`select id from cards where id = ${event.cardId} for update`;
      const existing = await db.cardLabel.findUnique({
        where: { cardId_labelId: { cardId: event.cardId, labelId: automation.actionLabelId } },
      });
      if (existing) return;
      await db.cardLabel.create({ data: { cardId: event.cardId, boardId: automation.boardId, labelId: automation.actionLabelId } });
      await writeAuditLog(db, {
        organizationId: event.organizationId,
        actorId: event.actorId,
        action: "CARD_UPDATED",
        entityType: "card",
        entityId: event.cardId,
        cardId: event.cardId,
        metadata: { ...metadata, labelIds: [automation.actionLabelId] },
      });
      return;
    }

    case "ASSIGN_USER": {
      if (!automation.actionUserId) return;
      const membership = await db.membership.findFirst({
        where: { organizationId: event.organizationId, userId: automation.actionUserId, status: "ACTIVE" },
      });
      if (!membership) return; // target left the workspace since the automation was set up
      if (!(await canUserReadBoard(db, automation.actionUserId, automation.boardId))) return; // no access to this board
      await db.$queryRaw`select id from cards where id = ${event.cardId} for update`;
      const existing = await db.cardAssignee.findFirst({
        where: { cardId: event.cardId, userId: automation.actionUserId },
      });
      if (existing) return;
      await db.cardAssignee.create({
        data: {
          organizationId: event.organizationId,
          boardId: automation.boardId,
          cardId: event.cardId,
          userId: automation.actionUserId,
        },
      });
      await writeAuditLog(db, {
        organizationId: event.organizationId,
        actorId: event.actorId,
        action: "CARD_ASSIGNED",
        entityType: "card",
        entityId: event.cardId,
        cardId: event.cardId,
        metadata,
      });
      await notifyCardAssigned(db, { cardId: event.cardId, assigneeId: automation.actionUserId, actorId: event.actorId });
      return;
    }
  }
}
