import type { Prisma, AuditAction } from "@prisma/client";

export async function writeAuditLog(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string | null;
    action: AuditAction;
    entityType: string;
    entityId: string;
    cardId?: string;
    /// For rows without a card (board-level events, deleted cards): keeps
    /// them inside the board's access boundary (validated by a DB trigger).
    boardId?: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  return db.auditLog.create({
    data: {
      organizationId: params.organizationId,
      actorId: params.actorId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      cardId: params.cardId,
      boardId: params.boardId,
      metadata: params.metadata,
    },
  });
}
