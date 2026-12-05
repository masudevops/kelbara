import type { BoardCard, WorkstreamOption } from "./types";
import { PRIORITY_META } from "./types";
import { assigneeId, assigneeName } from "./assignees";

export type GroupBy = "none" | "owner" | "assignee" | "priority" | "type" | "workstream";

export type Band = { key: string; label: string };

const UNASSIGNED_KEY = "__unassigned__";
const NO_OWNER_KEY = "__no_owner__";
const NO_TYPE_KEY = "__none__";
const NO_WORKSTREAM_KEY = "__no_workstream__";
const PRIORITY_ORDER = ["URGENT", "HIGH", "MEDIUM", "LOW"] as const;

// A card can have several assignees now — for banding purposes (an
// inherently single-bucket-per-card view) it's grouped under its first
// assignee, not duplicated across every assignee's band. There's no
// "primary" assignee concept anywhere else in the product (every
// assignee is equal), this is purely an implementation choice to keep
// swimlanes simple and avoid the drag-and-drop complexity of one card
// rendering in more than one place at once.
function bandKeyFor(card: BoardCard, groupBy: GroupBy): string {
  switch (groupBy) {
    case "owner":
      return card.owner?.id ?? NO_OWNER_KEY;
    case "assignee":
      return card.assignees.length > 0 ? assigneeId(card.assignees[0]) : UNASSIGNED_KEY;
    case "priority":
      return card.priority;
    case "type":
      return card.cardType?.id ?? NO_TYPE_KEY;
    case "workstream":
      return card.workstream?.id ?? NO_WORKSTREAM_KEY;
    case "none":
      return "__all__";
  }
}

/// Bands are computed from every card on the board, not just one
/// column's — that's what makes the same band appear in the same
/// position in every column, so the board still reads as a grid
/// instead of each column shuffling independently.
export function computeBands(allCards: BoardCard[], groupBy: GroupBy, workstreams: WorkstreamOption[] = []): Band[] {
  if (groupBy === "none") return [{ key: "__all__", label: "" }];

  // Workstreams keep the board's own order (set in board settings).
  if (groupBy === "workstream") {
    const used = new Set(allCards.map((card) => card.workstream?.id));
    const known = new Set(workstreams.map((w) => w.id));
    const bands = workstreams.filter((w) => used.has(w.id)).map((w) => ({ key: w.id, label: w.name }));
    for (const card of allCards) {
      if (card.workstream && !known.has(card.workstream.id)) {
        known.add(card.workstream.id);
        bands.push({ key: card.workstream.id, label: card.workstream.name });
      }
    }
    bands.push({ key: NO_WORKSTREAM_KEY, label: "No workstream" });
    return bands;
  }

  if (groupBy === "priority") {
    return PRIORITY_ORDER.map((p) => ({ key: p, label: PRIORITY_META[p].label }));
  }

  const labels = new Map<string, string>();
  for (const card of allCards) {
    if (groupBy === "owner" && card.owner) {
      labels.set(card.owner.id, card.owner.fullName ?? card.owner.email);
    } else if (groupBy === "assignee" && card.assignees.length > 0) {
      const first = card.assignees[0];
      labels.set(assigneeId(first), assigneeName(first));
    } else if (groupBy === "type" && card.cardType) {
      labels.set(card.cardType.id, card.cardType.name);
    }
  }

  const bands = [...labels.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([key, label]) => ({ key, label }));

  bands.push(
    groupBy === "owner"
      ? { key: NO_OWNER_KEY, label: "No owner" }
      : groupBy === "assignee"
        ? { key: UNASSIGNED_KEY, label: "Unassigned" }
        : { key: NO_TYPE_KEY, label: "No type" },
  );
  return bands;
}

/// Stable partition of `cards` into band order — used for BOTH rendering
/// (so bands appear grouped visually) and drag-end neighbor lookup (so
/// "before/after" position math agrees with what's visually adjacent).
/// Using the same function for both is what keeps a drag between bands
/// from producing a fractional-index jump to the wrong neighbor.
export function groupCardsByBand<T extends BoardCard>(cards: T[], bands: Band[], groupBy: GroupBy): T[] {
  const byKey = new Map<string, T[]>();
  for (const band of bands) byKey.set(band.key, []);

  // A card's key always matches one of `bands` in the normal case (both
  // are derived from the same board's cards) — the `?? []` fallback here
  // is only a guard against `bands` being computed from a stale render,
  // so a card is never silently dropped from the board.
  const overflow: T[] = [];
  for (const card of cards) {
    const key = bandKeyFor(card, groupBy);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(card);
    else overflow.push(card);
  }

  return [...bands.flatMap((band) => byKey.get(band.key) ?? []), ...overflow];
}

export function cardsInBand<T extends BoardCard>(cards: T[], band: Band, groupBy: GroupBy): T[] {
  return cards.filter((card) => bandKeyFor(card, groupBy) === band.key);
}

// A board's "Group by" choice, persisted per board id in localStorage —
// exposed as a tiny external store (read via useSyncExternalStore in
// Board.tsx) rather than component state synced from an effect, so the
// initial render matches the server (localStorage isn't available
// there) without a setState-during-effect render cascade.
const GROUP_BY_STORAGE_PREFIX = "kelbara-board-groupby-";
const groupByListeners = new Set<() => void>();

export function subscribeToGroupBy(callback: () => void) {
  groupByListeners.add(callback);
  return () => groupByListeners.delete(callback);
}

export function getStoredGroupBy(boardId: string): GroupBy {
  const saved = localStorage.getItem(`${GROUP_BY_STORAGE_PREFIX}${boardId}`);
  return saved === "owner" || saved === "assignee" || saved === "priority" || saved === "type" || saved === "workstream"
    ? saved
    : "none";
}

export function getStoredGroupByServerSnapshot(): GroupBy {
  return "none";
}

export function setStoredGroupBy(boardId: string, groupBy: GroupBy) {
  localStorage.setItem(`${GROUP_BY_STORAGE_PREFIX}${boardId}`, groupBy);
  groupByListeners.forEach((listener) => listener());
}
