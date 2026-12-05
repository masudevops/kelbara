import type { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { generateKeyBetween } from "fractional-indexing";
import { writeAuditLog } from "./audit.service";
import { requireBoardAccess } from "../board-access";
import { isAttachmentPathFor, removeAttachmentFiles } from "./attachment.service";
import type { ImportDraft } from "@/lib/csvImport";

/// Sign-off gate (Epic 16): a card can only enter a requiresApproval
/// column once its named approver has signed off. Lives here, not in the
/// router, so every path that places a card in a column — drag-and-drop,
/// "+ Add card", automations — is bound by it.
function assertCanEnterColumn(
  card: { approvedAt: Date | null } | null,
  column: { name: string; requiresApproval: boolean },
) {
  if (column.requiresApproval && !card?.approvedAt) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `Cards need sign-off before they can go into "${column.name}".`,
    });
  }
}

/// The type a new card gets when none is chosen: the board's default
/// (templates flag "Task"), else a type literally named "Task" for boards
/// created before the flag was set, else none (e.g. a blank board).
async function defaultCardTypeId(db: Prisma.TransactionClient, boardId: string): Promise<string | undefined> {
  const flagged = await db.cardType.findFirst({ where: { boardId, isDefault: true }, select: { id: true } });
  if (flagged) return flagged.id;
  const task = await db.cardType.findFirst({
    where: { boardId, name: { equals: "Task", mode: "insensitive" } },
    select: { id: true },
  });
  return task?.id;
}

/// Parent/child must stay a tree. Walks the proposed parent's full
/// ancestor chain (not just one level), so A→B→C→A is caught too.
///
/// Concurrency: two requests could each pass the check in isolation and
/// then both commit (A.parent=B alongside B.parent=A). A transaction-scoped
/// advisory lock per board serializes parent changes; since each request
/// is one READ COMMITTED transaction, the second one's ancestor walk runs
/// after the first commits and sees its write.
async function assertValidParent(
  db: Prisma.TransactionClient,
  params: { boardId: string; cardId: string; parentCardId: string },
) {
  if (params.parentCardId === params.cardId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A card can't be its own parent." });
  }
  await db.$executeRaw`select pg_advisory_xact_lock(hashtextextended(${"card-parent:" + params.boardId}, 0))`;

  const parent = await db.card.findUnique({ where: { id: params.parentCardId } });
  if (!parent || parent.boardId !== params.boardId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Parent must be a card on the same board." });
  }
  if (parent.archivedAt) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That card is archived. Restore it first." });
  }

  // Depth cap keeps the walk finite even if a cycle predates this check.
  const loop = await db.$queryRaw<unknown[]>`
    with recursive ancestors(id, depth) as (
      select parent_card_id, 1 from cards where id = ${params.parentCardId}
      union all
      select c.parent_card_id, a.depth + 1
        from cards c join ancestors a on c.id = a.id
       where a.depth < 1000
    )
    select 1 from ancestors where id = ${params.cardId} limit 1`;
  if (loop.length > 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That would create a loop: this card is already above it." });
  }
}

/// The one gate for writes to a card or anything hanging off it
/// (comments, checklist, custom fields, attachments, assignees, labels,
/// links, sign-off, automations). Archived cards are read-only until
/// restored, and so are cards on a deleted (archived) board. Reads,
/// restore and admin permanent delete don't go through this.
export async function loadWritableCard(db: Prisma.TransactionClient, cardId: string, userId: string) {
  const card = await db.card.findUnique({
    where: { id: cardId },
    include: { board: { select: { archivedAt: true } } },
  });
  if (!card) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }
  if (card.archivedAt) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "This card is archived. Restore it to make changes.",
    });
  }
  if (card.board.archivedAt) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This card's board has been deleted." });
  }
  // Board-level access (S3/M8): writes need edit access to the board.
  await requireBoardAccess(db, card.boardId, userId, "edit");
  return card;
}

/// When each card's current blocked period started: the first
/// CARD_BLOCKED after the most recent CARD_UNBLOCKED. Re-saving the
/// reason (another CARD_BLOCKED) doesn't reset the clock. Null when the
/// history has no record of the block (cards blocked before column moves
/// were logged as block/unblock).
export async function getBlockedSince(
  db: Prisma.TransactionClient,
  cardIds: string[],
): Promise<Map<string, Date>> {
  if (cardIds.length === 0) return new Map();
  const rows = await db.$queryRaw<{ card_id: string; since: Date }[]>`
    select b.card_id, min(b.created_at) as since
      from audit_logs b
     where b.card_id = any(${cardIds})
       and b.action = 'CARD_BLOCKED'
       and b.created_at > coalesce(
             (select max(u.created_at) from audit_logs u
               where u.card_id = b.card_id and u.action = 'CARD_UNBLOCKED'),
             '-infinity')
     group by b.card_id`;
  return new Map(rows.map((r) => [r.card_id, r.since]));
}

export async function createCard(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    boardId: string;
    columnId: string;
    title: string;
    cardTypeId?: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    /// Sub-task creation (roadmap 2.6): the caller has already checked the
    /// parent is a live card on this board.
    parentCardId?: string;
    workstreamId?: string | null;
  },
) {
  const [column, last] = await Promise.all([
    db.column.findUniqueOrThrow({ where: { id: params.columnId } }),
    db.card.findFirst({ where: { columnId: params.columnId }, orderBy: { position: "desc" } }),
  ]);
  if (column.boardId !== params.boardId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That column isn't on this board." });
  }
  if (params.cardTypeId) {
    const type = await db.cardType.findUnique({ where: { id: params.cardTypeId }, select: { boardId: true } });
    if (type?.boardId !== params.boardId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That card type isn't on this board." });
    }
  }
  // A brand-new card has no approval yet.
  assertCanEnterColumn(null, column);
  const cardTypeId = params.cardTypeId ?? (await defaultCardTypeId(db, params.boardId));

  const card = await db.card.create({
    data: {
      organizationId: params.organizationId,
      boardId: params.boardId,
      columnId: params.columnId,
      cardTypeId,
      title: params.title,
      priority: params.priority,
      position: generateKeyBetween(last?.position ?? null, null),
      isBlocked: column.isBlockedColumn,
      createdById: params.actorId,
      parentCardId: params.parentCardId,
      workstreamId: params.workstreamId ?? undefined,
    },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_CREATED",
    entityType: "card",
    entityId: card.id,
    cardId: card.id,
    ...(params.parentCardId ? { metadata: { parentCardId: params.parentCardId } } : {}),
  });
  if (card.isBlocked) {
    await writeAuditLog(db, {
      organizationId: params.organizationId,
      actorId: params.actorId,
      action: "CARD_BLOCKED",
      entityType: "card",
      entityId: card.id,
      cardId: card.id,
      metadata: { viaColumnId: column.id },
    });
  }

  return card;
}

export async function updateCard(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    cardId: string;
    boardId: string;
    title?: string;
    description?: string | null;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    startDate?: string | null;
    dueDate?: string | null;
    cardTypeId?: string | null;
    workstreamId?: string | null;
    location?: string | null;
    parentCardId?: string | null;
  },
) {
  const { cardId, organizationId, actorId, boardId, ...fields } = params;

  if (fields.parentCardId) {
    await assertValidParent(db, { boardId, cardId, parentCardId: fields.parentCardId });
  }
  if (fields.cardTypeId) {
    const type = await db.cardType.findUnique({ where: { id: fields.cardTypeId }, select: { boardId: true } });
    if (type?.boardId !== boardId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That card type isn't on this board." });
    }
  }
  if (fields.workstreamId) {
    const workstream = await db.workstream.findUnique({ where: { id: fields.workstreamId }, select: { boardId: true } });
    if (workstream?.boardId !== boardId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That workstream isn't on this board." });
    }
  }

  const card = await db.card.update({
    where: { id: cardId },
    data: {
      title: fields.title,
      description: fields.description,
      priority: fields.priority,
      startDate:
        fields.startDate === undefined ? undefined : fields.startDate ? new Date(fields.startDate) : null,
      dueDate: fields.dueDate === undefined ? undefined : fields.dueDate ? new Date(fields.dueDate) : null,
      cardTypeId: fields.cardTypeId,
      workstreamId: fields.workstreamId,
      location: fields.location,
      parentCardId: fields.parentCardId,
    },
  });

  await writeAuditLog(db, {
    organizationId,
    actorId,
    action: "CARD_UPDATED",
    entityType: "card",
    entityId: card.id,
    cardId: card.id,
    metadata: fields,
  });

  return card;
}

export async function moveCard(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    cardId: string;
    columnId: string;
    beforePosition: string | null;
    afterPosition: string | null;
  },
) {
  const [card, targetColumn] = await Promise.all([
    db.card.findUniqueOrThrow({ where: { id: params.cardId } }),
    db.column.findUniqueOrThrow({ where: { id: params.columnId } }),
  ]);

  if (targetColumn.boardId !== card.boardId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "A card can only move between columns on its own board." });
  }

  const changingColumn = card.columnId !== params.columnId;
  // Reordering within the gated column is fine; entering it isn't.
  if (changingColumn) assertCanEnterColumn(card, targetColumn);
  let isBlocked = card.isBlocked;
  if (changingColumn) {
    if (targetColumn.isBlockedColumn) {
      isBlocked = true;
    } else if (card.isBlocked) {
      // Only auto-clear if it was blocked because of the column it's
      // leaving — a manual block set via toggleBlocked while sitting in a
      // non-blocked column is unaffected by moves through other columns.
      const previousColumn = await db.column.findUnique({ where: { id: card.columnId } });
      if (previousColumn?.isBlockedColumn) {
        isBlocked = false;
      }
    }
  }

  const updated = await db.card.update({
    where: { id: params.cardId },
    data: {
      columnId: params.columnId,
      position: generateKeyBetween(params.beforePosition, params.afterPosition),
      isBlocked,
      blockedReason: isBlocked ? card.blockedReason : null,
    },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_MOVED",
    entityType: "card",
    entityId: updated.id,
    cardId: updated.id,
    metadata: { fromColumnId: card.columnId, toColumnId: params.columnId },
  });
  // Column-driven block changes are logged like manual ones, so
  // "blocked since" and the activity history cover both.
  if (isBlocked !== card.isBlocked) {
    await writeAuditLog(db, {
      organizationId: params.organizationId,
      actorId: params.actorId,
      action: isBlocked ? "CARD_BLOCKED" : "CARD_UNBLOCKED",
      entityType: "card",
      entityId: updated.id,
      cardId: updated.id,
      metadata: { viaColumnId: params.columnId },
    });
  }

  return updated;
}

export async function toggleBlocked(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    cardId: string;
    boardId: string;
    isBlocked: boolean;
    blockedReason?: string | null;
    blockedByCardId?: string | null;
  },
) {
  if (params.isBlocked && params.blockedByCardId) {
    if (params.blockedByCardId === params.cardId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "A card can't block itself." });
    }
    const blocker = await db.card.findUnique({ where: { id: params.blockedByCardId } });
    if (!blocker || blocker.boardId !== params.boardId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Blocked-by must be a card on the same board." });
    }
    if (blocker.archivedAt) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That card is archived. Restore it first." });
    }
  }

  const card = await db.card.update({
    where: { id: params.cardId },
    data: {
      isBlocked: params.isBlocked,
      blockedReason: params.isBlocked ? (params.blockedReason ?? null) : null,
      blockedByCardId: params.isBlocked ? (params.blockedByCardId ?? null) : null,
    },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: params.isBlocked ? "CARD_BLOCKED" : "CARD_UNBLOCKED",
    entityType: "card",
    entityId: card.id,
    cardId: card.id,
  });

  return card;
}

/// Archive is the everyday "remove": the card leaves every board view,
/// count, search and reminder, but keeps its history and can be restored.
/// Children, and cards it blocks, are left as they are; they show the
/// link as archived.
export async function setCardArchived(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string; archived: boolean },
) {
  const card = await db.card.findUniqueOrThrow({ where: { id: params.cardId } });
  if (Boolean(card.archivedAt) === params.archived) return card;

  const updated = await db.card.update({
    where: { id: params.cardId },
    data: { archivedAt: params.archived ? new Date() : null },
  });

  // CARD_UPDATED + metadata until dedicated audit actions land (M6).
  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_UPDATED",
    entityType: "card",
    entityId: updated.id,
    cardId: updated.id,
    metadata: { archived: params.archived },
  });

  return updated;
}

/// Permanent delete. Callers enforce who may do it (org admin); this
/// enforces that only an archived card can go, so nothing is ever
/// deleted straight off the board. The audit row keeps the title, since
/// the card it points at is gone.
///
/// Attachment files are NOT removed here. Their rows cascade with the
/// card, and their storage paths (only ones under this card's own
/// prefix) are recorded on the audit row as `storageCleanup: "pending"`.
/// The files are removed by cleanupDeletedCardFiles once this
/// transaction has committed, so a failed delete never loses files, and
/// a failed cleanup stays visible and can be retried.
export async function deleteCard(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string },
) {
  const card = await db.card.findUniqueOrThrow({ where: { id: params.cardId } });
  if (!card.archivedAt) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Archive this card before deleting it permanently.",
    });
  }

  const attachments = await db.attachment.findMany({
    where: { cardId: params.cardId },
    select: { storagePath: true },
  });
  const storagePaths = attachments
    .map((a) => a.storagePath)
    .filter((p) => isAttachmentPathFor(p, card.organizationId, card.id));

  await db.card.delete({ where: { id: params.cardId } });

  const auditLog = await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_DELETED",
    entityType: "card",
    entityId: params.cardId,
    boardId: card.boardId,
    metadata: {
      title: card.title,
      boardId: card.boardId,
      ...(storagePaths.length > 0 ? { storagePaths, storageCleanup: "pending" } : {}),
    },
  });

  return { auditLogId: auditLog.id, pendingFiles: storagePaths.length };
}

type DeletedCardMetadata = { title?: string; boardId?: string; storagePaths?: string[]; storageCleanup?: string };

/// Removes a permanently deleted card's attachment files, identified by
/// its CARD_DELETED audit row. Idempotent: a row that's already "done"
/// is a no-op, and storage treats already-removed paths as success.
/// Paths are re-checked against the deleted card's prefix, so a tampered
/// or stale row can't reach other files. Only the cleanup status on the
/// row changes; who deleted what, and when, is never rewritten.
export async function cleanupDeletedCardFiles(db: Prisma.TransactionClient, auditLogId: string) {
  const entry = await db.auditLog.findUnique({ where: { id: auditLogId } });
  if (!entry || entry.action !== "CARD_DELETED") {
    throw new TRPCError({ code: "NOT_FOUND" });
  }
  const meta = (entry.metadata ?? {}) as DeletedCardMetadata;
  if (meta.storageCleanup !== "pending") return { ok: true, removed: 0 };

  const paths = (meta.storagePaths ?? []).filter((p) => isAttachmentPathFor(p, entry.organizationId, entry.entityId));
  const { ok } = await removeAttachmentFiles(paths);
  if (!ok) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "The card was deleted, but its attachment files couldn't be removed yet. Retry from board settings.",
    });
  }

  await db.auditLog.update({
    where: { id: entry.id },
    data: { metadata: { ...meta, storageCleanup: "done" } },
  });
  return { ok: true, removed: paths.length };
}

/// Deleted cards on a board whose attachment files still need removing.
export async function listPendingFileCleanups(db: Prisma.TransactionClient, boardId: string) {
  const entries = await db.auditLog.findMany({
    where: {
      action: "CARD_DELETED",
      AND: [
        { metadata: { path: ["boardId"], equals: boardId } },
        { metadata: { path: ["storageCleanup"], equals: "pending" } },
      ],
    },
    select: { id: true, createdAt: true, metadata: true },
    orderBy: { createdAt: "desc" },
  });
  return entries.map((e) => {
    const meta = (e.metadata ?? {}) as DeletedCardMetadata;
    return { auditLogId: e.id, deletedAt: e.createdAt, title: meta.title ?? "Deleted card", files: meta.storagePaths?.length ?? 0 };
  });
}

export async function setCardLabels(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string; labelIds: string[] },
) {
  // Row lock so two overlapping setLabels calls for the same card (rapid
  // toggle clicks each firing their own request) serialize instead of
  // racing — without this, a "delete all, recreate desired set" pattern
  // lets whichever transaction happens to commit last win, regardless of
  // which one the client issued last (Epic 8.1).
  const [{ board_id: boardId }] = await db.$queryRaw<{ board_id: string }[]>`select board_id from cards where id = ${params.cardId} for update`;

  await db.cardLabel.deleteMany({ where: { cardId: params.cardId } });
  if (params.labelIds.length > 0) {
    await db.cardLabel.createMany({
      data: params.labelIds.map((labelId) => ({ cardId: params.cardId, boardId, labelId })),
    });
  }

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_UPDATED",
    entityType: "card",
    entityId: params.cardId,
    cardId: params.cardId,
    metadata: { labelIds: params.labelIds },
  });
}

/// Replaces a card's full assignee set (registered members and/or
/// external contacts — same never-both-on-one-row rule the legacy
/// single-assignee columns used to enforce, just per row now instead of
/// per card). Diffs against the current rows rather than
/// delete-then-recreate-everything so callers can tell which
/// assignments are genuinely new (returned as `addedUserIds`) — the
/// router uses that to send assignment notifications once per newly-
/// added person, not once per save regardless of what actually changed.
export async function setCardAssignees(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    cardId: string;
    assignees: { userId?: string; contactId?: string }[];
  },
) {
  // Same row-lock reasoning as setCardLabels above — this reads
  // "current" assignees then writes a diff against it, which two
  // overlapping requests for the same card could otherwise race (Epic
  // 8.1's finding turned out to affect assignees too, not just labels).
  const [{ board_id: boardId }] = await db.$queryRaw<{ board_id: string }[]>`select board_id from cards where id = ${params.cardId} for update`;

  const current = await db.cardAssignee.findMany({ where: { cardId: params.cardId } });

  const desiredUserIds = new Set(params.assignees.map((a) => a.userId).filter((v): v is string => !!v));
  const desiredContactIds = new Set(params.assignees.map((a) => a.contactId).filter((v): v is string => !!v));
  const existingUserIds = new Set(current.filter((r) => r.userId).map((r) => r.userId!));
  const existingContactIds = new Set(current.filter((r) => r.contactId).map((r) => r.contactId!));

  const toRemove = current.filter(
    (row) =>
      (row.userId && !desiredUserIds.has(row.userId)) || (row.contactId && !desiredContactIds.has(row.contactId)),
  );
  const addedUserIds = [...desiredUserIds].filter((id) => !existingUserIds.has(id));
  const addedContactIds = [...desiredContactIds].filter((id) => !existingContactIds.has(id));

  if (toRemove.length > 0) {
    await db.cardAssignee.deleteMany({ where: { id: { in: toRemove.map((row) => row.id) } } });
  }
  if (addedUserIds.length > 0 || addedContactIds.length > 0) {
    await db.cardAssignee.createMany({
      data: [
        ...addedUserIds.map((userId) => ({ organizationId: params.organizationId, boardId, cardId: params.cardId, userId })),
        ...addedContactIds.map((contactId) => ({
          organizationId: params.organizationId,
          boardId,
          cardId: params.cardId,
          contactId,
        })),
      ],
    });
  }

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_UPDATED",
    entityType: "card",
    entityId: params.cardId,
    cardId: params.cardId,
    metadata: { assigneeUserIds: [...desiredUserIds], assigneeContactIds: [...desiredContactIds] },
  });

  return { addedUserIds };
}

/// Sets (or clears) the card's responsible owner (roadmap 2.4). The owner
/// is always an assignee: someone not yet assigned is added first. Returns
/// whether that happened, so the caller can notify them.
export async function setCardOwner(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string; ownerId: string | null },
) {
  const [{ board_id: boardId, owner_id: previous }] = await db.$queryRaw<{ board_id: string; owner_id: string | null }[]>`
    select board_id, owner_id from cards where id = ${params.cardId} for update`;
  let assigned = false;
  if (params.ownerId) {
    const existing = await db.cardAssignee.findFirst({ where: { cardId: params.cardId, userId: params.ownerId } });
    if (!existing) {
      await db.cardAssignee.create({
        data: { organizationId: params.organizationId, boardId, cardId: params.cardId, userId: params.ownerId },
      });
      assigned = true;
    }
  }
  if (previous === params.ownerId) return { assigned, changed: false };
  await db.card.update({ where: { id: params.cardId }, data: { ownerId: params.ownerId } });
  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_UPDATED",
    entityType: "card",
    entityId: params.cardId,
    cardId: params.cardId,
    metadata: { ownerId: params.ownerId, previousOwnerId: previous },
  });
  return { assigned, changed: true };
}

/// Names (or clears) the card's approver. Any change resets an existing
/// sign-off — an approval belongs to the person who gave it. Returns
/// whether a new approver was set, so the router can notify them.
export async function setCardApprover(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string; approverId: string | null },
) {
  const card = await db.card.findUniqueOrThrow({ where: { id: params.cardId } });
  if (card.approverId === params.approverId) return { card, changed: false };

  const updated = await db.card.update({
    where: { id: params.cardId },
    data: { approverId: params.approverId, approvedAt: null },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "CARD_APPROVER_SET",
    entityType: "card",
    entityId: updated.id,
    cardId: updated.id,
    metadata: { approverId: params.approverId },
  });

  return { card: updated, changed: true };
}

/// Signs off (or revokes sign-off on) a card. Only the named approver
/// may do this. Revoking doesn't move a card back out of a gated column
/// it's already in — it just means it can't re-enter one.
export async function setCardApproval(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; cardId: string; approved: boolean },
) {
  const card = await db.card.findUniqueOrThrow({ where: { id: params.cardId } });
  if (!card.approverId || card.approverId !== params.actorId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only this card's approver can sign it off." });
  }
  if (Boolean(card.approvedAt) === params.approved) return { card, changed: false };

  const updated = await db.card.update({
    where: { id: params.cardId },
    data: { approvedAt: params.approved ? new Date() : null },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: params.approved ? "CARD_APPROVED" : "CARD_APPROVAL_REVOKED",
    entityType: "card",
    entityId: updated.id,
    cardId: updated.id,
  });

  return { card: updated, changed: true };
}

/// CSV import (roadmap 2.8): creates validated drafts on one board, in the
/// caller's transaction, so an import lands completely or not at all. Each
/// task gets a normal ID, position (appended to its column, in file order)
/// and CARD_CREATED audit entry tagged with the source. Imports don't send
/// assignment notifications or run automations: a 200-row file would
/// otherwise flood people's inboxes.
export async function importCards(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    boardId: string;
    drafts: ImportDraft[];
  },
) {
  const columnIds = [...new Set(params.drafts.map((d) => d.columnId))];
  const [columns, fallbackTypeId] = await Promise.all([
    db.column.findMany({ where: { id: { in: columnIds }, boardId: params.boardId } }),
    defaultCardTypeId(db, params.boardId),
  ]);
  const columnById = new Map(columns.map((c) => [c.id, c]));
  const lastPosition = new Map<string, string | null>();
  for (const id of columnIds) {
    const last = await db.card.findFirst({ where: { columnId: id }, orderBy: { position: "desc" }, select: { position: true } });
    lastPosition.set(id, last?.position ?? null);
  }

  const created: { id: string; key: string }[] = [];
  for (const draft of params.drafts) {
    const column = columnById.get(draft.columnId);
    if (!column) throw new TRPCError({ code: "BAD_REQUEST", message: "That column isn't on this board." });
    assertCanEnterColumn(null, column);
    const position = generateKeyBetween(lastPosition.get(column.id) ?? null, null);
    lastPosition.set(column.id, position);
    const isBlocked = draft.isBlocked ?? column.isBlockedColumn;
    const card = await db.card.create({
      data: {
        organizationId: params.organizationId,
        boardId: params.boardId,
        columnId: column.id,
        cardTypeId: draft.cardTypeId ?? fallbackTypeId,
        workstreamId: draft.workstreamId,
        title: draft.title,
        description: draft.description,
        priority: draft.priority,
        startDate: draft.startDate,
        dueDate: draft.dueDate,
        location: draft.location,
        isBlocked,
        blockedReason: isBlocked ? draft.blockedReason : null,
        position,
        createdById: params.actorId,
      },
      select: { id: true, key: true },
    });
    if (draft.assignees.length > 0) {
      await db.cardAssignee.createMany({
        data: draft.assignees.map((a) => ({
          organizationId: params.organizationId,
          boardId: params.boardId,
          cardId: card.id,
          ...a,
        })),
      });
    }
    if (draft.labelIds.length > 0) {
      await db.cardLabel.createMany({
        data: draft.labelIds.map((labelId) => ({ cardId: card.id, boardId: params.boardId, labelId })),
      });
    }
    if (draft.ownerId) {
      await db.card.update({ where: { id: card.id }, data: { ownerId: draft.ownerId } });
    }
    await writeAuditLog(db, {
      organizationId: params.organizationId,
      actorId: params.actorId,
      action: "CARD_CREATED",
      entityType: "card",
      entityId: card.id,
      cardId: card.id,
      metadata: { source: "csv-import" },
    });
    created.push(card);
  }
  return created;
}
