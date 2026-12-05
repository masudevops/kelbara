/// List/Table view (roadmap 2.5): pure helpers for columns, sorting,
/// grouping and saved preferences. No I/O, so they're unit-tested in
/// tests/unit/list-table.test.ts.
import { PRIORITY_META, openBlockers, type BoardCard } from "./types";
import { assigneeName, collaborators } from "./assignees";

export type SortDir = "asc" | "desc";
export type ListGroupBy = "none" | "status" | "owner" | "priority" | "type" | "workstream";

export type ListColumn = {
  id: string;
  label: string;
  width: number;
  /// Shown by default (the rest are opt-in from the Columns menu).
  defaultVisible: boolean;
  sortable: boolean;
};

export const BUILTIN_COLUMNS: ListColumn[] = [
  { id: "key", label: "ID", width: 96, defaultVisible: true, sortable: true },
  { id: "title", label: "Title", width: 280, defaultVisible: true, sortable: true },
  { id: "status", label: "Status", width: 150, defaultVisible: true, sortable: true },
  { id: "type", label: "Type", width: 130, defaultVisible: true, sortable: true },
  { id: "workstream", label: "Workstream", width: 150, defaultVisible: true, sortable: true },
  { id: "priority", label: "Priority", width: 110, defaultVisible: true, sortable: true },
  { id: "owner", label: "Owner", width: 160, defaultVisible: true, sortable: true },
  { id: "collaborators", label: "Collaborators", width: 180, defaultVisible: true, sortable: false },
  { id: "startDate", label: "Start", width: 140, defaultVisible: false, sortable: true },
  { id: "dueDate", label: "Due", width: 140, defaultVisible: true, sortable: true },
  { id: "labels", label: "Labels", width: 160, defaultVisible: true, sortable: false },
  { id: "blocked", label: "Blocked", width: 90, defaultVisible: true, sortable: true },
  { id: "waitingOn", label: "Waiting on", width: 140, defaultVisible: true, sortable: true },
  { id: "checklist", label: "Checklist", width: 100, defaultVisible: true, sortable: true },
];

export const MIN_COLUMN_WIDTH = 64;
export const MAX_COLUMN_WIDTH = 640;

/// Custom-field columns: "cf:<definition id>", hidden by default. A field
/// name shared by two card types gets the type name appended.
export function customFieldColumns(
  fields: { id: string; name: string; cardTypeId: string }[],
  cardTypes: { id: string; name: string }[],
): ListColumn[] {
  const counts = new Map<string, number>();
  for (const f of fields) counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
  return fields.map((f) => {
    const typeName = cardTypes.find((t) => t.id === f.cardTypeId)?.name;
    return {
      id: `cf:${f.id}`,
      label: (counts.get(f.name) ?? 0) > 1 && typeName ? `${f.name} (${typeName})` : f.name,
      width: 140,
      defaultVisible: false,
      sortable: true,
    };
  });
}

export type ListPrefs = {
  /// Column ids in display order that are visible; null = defaults.
  visible: string[] | null;
  widths: Record<string, number>;
  sort: { key: string; dir: SortDir } | null;
  groupBy: ListGroupBy;
};

export const DEFAULT_LIST_PREFS: ListPrefs = { visible: null, widths: {}, sort: null, groupBy: "none" };

const GROUPS: ListGroupBy[] = ["none", "status", "owner", "priority", "type", "workstream"];

/// Saved preferences, tolerating anything malformed or out of date.
export function parseListPrefs(raw: string | null): ListPrefs {
  if (!raw) return DEFAULT_LIST_PREFS;
  try {
    const p = JSON.parse(raw) as Partial<ListPrefs>;
    const widths: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.widths ?? {})) {
      if (typeof v === "number" && Number.isFinite(v)) widths[k] = clampWidth(v);
    }
    return {
      visible: Array.isArray(p.visible) ? p.visible.filter((v): v is string => typeof v === "string") : null,
      widths,
      sort:
        p.sort && typeof p.sort.key === "string" && (p.sort.dir === "asc" || p.sort.dir === "desc")
          ? { key: p.sort.key, dir: p.sort.dir }
          : null,
      groupBy: GROUPS.includes(p.groupBy as ListGroupBy) ? (p.groupBy as ListGroupBy) : "none",
    };
  } catch {
    return DEFAULT_LIST_PREFS;
  }
}

export function clampWidth(w: number): number {
  return Math.round(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, w)));
}

/// Columns that are always shown (and stay pinned on the left).
export const FIXED_COLUMNS = ["key", "title"];

/// The visible columns, in their standard order. ID and Title are always
/// shown; saved ids that no longer exist (a deleted custom field) drop out.
export function visibleColumns(all: ListColumn[], prefs: ListPrefs): ListColumn[] {
  const ids = new Set(prefs.visible ?? all.filter((c) => c.defaultVisible).map((c) => c.id));
  for (const fixed of FIXED_COLUMNS) ids.add(fixed);
  return all.filter((c) => ids.has(c.id)).map((c) => ({ ...c, width: prefs.widths[c.id] ?? c.width }));
}

export type ListContext = {
  /// Column id → name and board order.
  statuses: Map<string, { name: string; order: number }>;
  fieldValues: Record<string, Record<string, string | null>>;
  /// Workstream id → board order (roadmap 2.3).
  workstreamOrder?: Map<string, number>;
};

const PRIORITY_RANK: Record<string, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function personName(p: { fullName: string | null; email: string } | null): string {
  return p ? (p.fullName ?? p.email) : "";
}

/// Sort value for a column; null sorts last whichever the direction.
export function sortValue(card: BoardCard, key: string, ctx: ListContext): string | number | null {
  switch (key) {
    case "key":
      return card.number;
    case "title":
      return card.title.toLowerCase();
    case "status":
      return ctx.statuses.get(card.columnId)?.order ?? null;
    case "type":
      return card.cardType?.name.toLowerCase() ?? null;
    case "workstream":
      return card.workstream ? (ctx.workstreamOrder?.get(card.workstream.id) ?? card.workstream.name.toLowerCase()) : null;
    case "priority":
      return PRIORITY_RANK[card.priority];
    case "owner":
      return card.owner ? personName(card.owner).toLowerCase() : null;
    case "startDate":
      return card.startDate ? new Date(card.startDate).getTime() : null;
    case "dueDate":
      return card.dueDate ? new Date(card.dueDate).getTime() : null;
    case "blocked":
      return card.isBlocked ? 0 : 1;
    case "waitingOn": {
      const n = openBlockers(card).length;
      return n === 0 ? null : n;
    }
    case "checklist": {
      const total = card.checklistItems.length;
      return total === 0 ? null : card.checklistItems.filter((i) => i.isDone).length / total;
    }
    default: {
      if (!key.startsWith("cf:")) return null;
      const raw = ctx.fieldValues[card.id]?.[key.slice(3)];
      if (raw === null || raw === undefined || raw === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw.toLowerCase();
    }
  }
}

/// Stable sort; without a sort, board order (column, then position).
export function sortCards(cards: BoardCard[], sort: ListPrefs["sort"], ctx: ListContext): BoardCard[] {
  const boardOrder = (a: BoardCard, b: BoardCard) =>
    (ctx.statuses.get(a.columnId)?.order ?? 0) - (ctx.statuses.get(b.columnId)?.order ?? 0) ||
    (a.position < b.position ? -1 : a.position > b.position ? 1 : 0);
  if (!sort) return [...cards].sort(boardOrder);
  const dir = sort.dir === "asc" ? 1 : -1;
  return [...cards].sort((a, b) => {
    const va = sortValue(a, sort.key, ctx);
    const vb = sortValue(b, sort.key, ctx);
    if (va === null && vb === null) return boardOrder(a, b);
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir || boardOrder(a, b);
    return String(va).localeCompare(String(vb)) * dir || boardOrder(a, b);
  });
}

export type ListGroup = { key: string; label: string; cards: BoardCard[] };

/// Groups keep the sorted order inside each group. Group order follows the
/// board (status), urgency (priority) or name, with "none" groups last.
export function groupCards(cards: BoardCard[], groupBy: ListGroupBy, ctx: ListContext): ListGroup[] {
  if (groupBy === "none") return [{ key: "all", label: "", cards }];
  const groups = new Map<string, ListGroup & { rank: number | string }>();
  for (const card of cards) {
    let key: string;
    let label: string;
    let rank: number | string;
    switch (groupBy) {
      case "status": {
        const s = ctx.statuses.get(card.columnId);
        key = card.columnId;
        label = s?.name ?? "Unknown";
        rank = s?.order ?? Number.MAX_SAFE_INTEGER;
        break;
      }
      case "owner":
        key = card.owner?.id ?? "__none__";
        label = card.owner ? personName(card.owner) : "No owner";
        rank = card.owner ? label.toLowerCase() : "￿";
        break;
      case "priority":
        key = card.priority;
        label = PRIORITY_META[card.priority].label;
        rank = PRIORITY_RANK[card.priority];
        break;
      case "type":
        key = card.cardType?.id ?? "__none__";
        label = card.cardType?.name ?? "No type";
        rank = card.cardType ? label.toLowerCase() : "￿";
        break;
      case "workstream":
        key = card.workstream?.id ?? "__none__";
        label = card.workstream?.name ?? "No workstream";
        rank = card.workstream
          ? (ctx.workstreamOrder?.get(card.workstream.id) ?? Number.MAX_SAFE_INTEGER - 1)
          : Number.MAX_SAFE_INTEGER;
        break;
    }
    const group = groups.get(key) ?? { key, label, cards: [], rank };
    group.cards.push(card);
    groups.set(key, group);
  }
  return [...groups.values()]
    .sort((a, b) =>
      typeof a.rank === "number" && typeof b.rank === "number"
        ? a.rank - b.rank
        : String(a.rank).localeCompare(String(b.rank)),
    )
    .map(({ key, label, cards: groupCards }) => ({ key, label, cards: groupCards }));
}

/// Free-text filter: ID, title, owner, collaborators or labels.
export function matchesText(card: BoardCard, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    card.key.toLowerCase().includes(q) ||
    card.title.toLowerCase().includes(q) ||
    personName(card.owner).toLowerCase().includes(q) ||
    collaborators(card).some((a) => assigneeName(a).toLowerCase().includes(q)) ||
    card.labels.some((l) => l.label.name.toLowerCase().includes(q))
  );
}
