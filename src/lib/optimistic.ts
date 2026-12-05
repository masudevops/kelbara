import { generateKeyBetween } from "fractional-indexing";
import type { BoardCard, BoardColumn } from "@/components/board/types";

/// Pure helpers for optimistic UI updates (Epic 13): each takes the
/// current cached/local value plus the mutation's input and returns what
/// the UI should show before the server answers. The server's response
/// (a refetch on settle) always remains the source of truth — these only
/// bridge the round trip.

const TEMP_PREFIX = "temp-";

export function tempId(): string {
  return `${TEMP_PREFIX}${crypto.randomUUID()}`;
}

/// Rows created optimistically have no server ID yet, so anything that
/// would send their ID to the server (open, drag, edit, delete) must
/// skip them until the refetch swaps in the real row.
export function isTempId(id: string): boolean {
  return id.startsWith(TEMP_PREFIX);
}

/// Mirrors updateCardSchema: dates arrive as ISO strings (or null) but
/// the cached card holds Date instances (superjson-hydrated).
export type CardPatch = {
  title?: string;
  description?: string | null;
  priority?: BoardCard["priority"];
  startDate?: string | null;
  dueDate?: string | null;
  cardTypeId?: string | null;
  workstreamId?: string | null;
  location?: string | null;
  parentCardId?: string | null;
};

type PatchableCard = {
  title: string;
  description: string | null;
  priority: BoardCard["priority"];
  startDate: Date | null;
  dueDate: Date | null;
  cardTypeId: string | null;
  workstreamId: string | null;
  location: string | null;
  parentCardId: string | null;
};

const toDate = (value: string | null) => (value ? new Date(value) : null);

/// Applies only the fields present in `patch`. Relations derived from an
/// ID (`cardType`, `parent`) are left for the settle refetch to fill in —
/// the panel reads the ID fields directly for its inputs.
export function applyCardPatch<T extends PatchableCard>(card: T, patch: CardPatch): T {
  const changes: Partial<PatchableCard> = {};
  if (patch.title !== undefined) changes.title = patch.title;
  if (patch.description !== undefined) changes.description = patch.description;
  if (patch.priority !== undefined) changes.priority = patch.priority;
  if (patch.startDate !== undefined) changes.startDate = toDate(patch.startDate);
  if (patch.dueDate !== undefined) changes.dueDate = toDate(patch.dueDate);
  if (patch.cardTypeId !== undefined) changes.cardTypeId = patch.cardTypeId;
  if (patch.workstreamId !== undefined) changes.workstreamId = patch.workstreamId;
  if (patch.location !== undefined) changes.location = patch.location;
  if (patch.parentCardId !== undefined) changes.parentCardId = patch.parentCardId;
  return { ...card, ...changes };
}

type BlockableCard = {
  isBlocked: boolean;
  blockedReason: string | null;
  blockedByCardId: string | null;
  blockedByCard: { id: string; title: string } | null;
};

/// Mirrors card.toggleBlocked: unblocking clears the reason and link.
export function applyBlockedPatch<T extends BlockableCard>(
  card: T,
  input: { isBlocked: boolean; blockedReason?: string | null; blockedByCardId?: string | null },
): T {
  const blockedReason = input.isBlocked ? (input.blockedReason ?? null) : null;
  const blockedByCardId = input.isBlocked ? (input.blockedByCardId ?? null) : null;
  return {
    ...card,
    isBlocked: input.isBlocked,
    blockedReason,
    blockedByCardId,
    // Keep the linked card's title if the link didn't change; otherwise
    // drop it until the refetch brings the new one.
    blockedByCard: card.blockedByCard?.id === blockedByCardId ? card.blockedByCard : null,
  };
}

export function setChecklistItemDone<T extends { checklistItems: { id: string; isDone: boolean }[] }>(
  card: T,
  itemId: string,
  isDone: boolean,
): T {
  return {
    ...card,
    checklistItems: card.checklistItems.map((item) => (item.id === itemId ? { ...item, isDone } : item)),
  };
}

export function removeById<T extends { id: string }>(rows: T[], id: string): T[] {
  return rows.filter((row) => row.id !== id);
}

/// A placeholder card shown at the bottom of a column while card.create
/// is in flight. Its position sorts after the column's last card, the
/// same place the server puts a new card.
export function makeTempBoardCard(column: BoardColumn, title: string): BoardCard {
  const last = column.cards[column.cards.length - 1];
  return {
    id: tempId(),
    key: "",
    number: 0,
    owner: null,
    dependsOn: [],
    columnId: column.id,
    title,
    priority: "MEDIUM",
    isBlocked: column.isBlockedColumn,
    blockedReason: null,
    blockedByCard: null,
    location: null,
    startDate: null,
    dueDate: null,
    position: generateKeyBetween(last?.position ?? null, null),
    description: null,
    cardType: null,
    workstream: null,
    assignees: [],
    labels: [],
    checklistItems: [],
    _count: { comments: 0, attachments: 0 },
    parent: null,
    approverId: null,
    approvedAt: null,
    children: [],
  };
}

export function addCardToColumn(columns: BoardColumn[], columnId: string, card: BoardCard): BoardColumn[] {
  return columns.map((col) => (col.id === columnId ? { ...col, cards: [...col.cards, card] } : col));
}

export function removeCardFromColumns(columns: BoardColumn[], cardId: string): BoardColumn[] {
  return columns.map((col) =>
    col.cards.some((c) => c.id === cardId) ? { ...col, cards: removeById(col.cards, cardId) } : col,
  );
}
