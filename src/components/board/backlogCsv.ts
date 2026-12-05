import { assigneeName } from "./assignees";
import { PRIORITY_META, type BoardCard, type CardTypeOption } from "./types";

export type ExportField = { id: string; name: string; cardTypeId: string };

/// Dates as YYYY-MM-DD (UTC, matching how the card panel's date inputs
/// store them), which every spreadsheet app parses as a date.
function isoDate(date: Date | null): string {
  return date ? new Date(date).toISOString().slice(0, 10) : "";
}

/// Builds the Backlog CSV rows (header first) for exactly the cards
/// given — the caller passes its already filtered + sorted list, so the
/// export matches what's on screen. Custom fields become one column
/// each; a field name shared by two card types is disambiguated with the
/// type's name so the columns don't silently merge.
export function buildBacklogRows({
  cards,
  columnNames,
  cardTypes,
  fields,
  fieldValues,
}: {
  cards: BoardCard[];
  columnNames: Record<string, string>;
  cardTypes: CardTypeOption[];
  fields: ExportField[];
  fieldValues: Record<string, Record<string, string | null>>;
}): (string | number)[][] {
  const typeName = new Map(cardTypes.map((t) => [t.id, t.name]));
  const nameCounts = new Map<string, number>();
  for (const f of fields) nameCounts.set(f.name, (nameCounts.get(f.name) ?? 0) + 1);
  const fieldHeaders = fields.map((f) =>
    (nameCounts.get(f.name) ?? 0) > 1 ? `${f.name} (${typeName.get(f.cardTypeId) ?? "Unknown type"})` : f.name,
  );

  const header = [
    "ID",
    "Title",
    "Status",
    "Type",
    "Workstream",
    "Priority",
    "Owner",
    "Assignees",
    "Labels",
    "Start date",
    "Due date",
    "Blocked",
    "Blocked reason",
    "Blocked by",
    "Location",
    "Parent",
    "Checklist done",
    "Checklist total",
    "Comments",
    "Description",
    ...fieldHeaders,
  ];

  const rows = cards.map((card) => {
    const values = fieldValues[card.id] ?? {};
    return [
      card.key,
      card.title,
      columnNames[card.columnId] ?? "",
      card.cardType?.name ?? "",
      card.workstream?.name ?? "",
      PRIORITY_META[card.priority].label,
      card.owner ? (card.owner.fullName ?? card.owner.email) : "",
      card.assignees.map(assigneeName).join("; "),
      card.labels.map((l) => l.label.name).join("; "),
      isoDate(card.startDate),
      isoDate(card.dueDate),
      card.isBlocked ? "Yes" : "No",
      card.blockedReason ?? "",
      card.blockedByCard?.title ?? "",
      card.location ?? "",
      card.parent?.title ?? "",
      card.checklistItems.filter((i) => i.isDone).length,
      card.checklistItems.length,
      card._count.comments,
      card.description ?? "",
      // A field only applies to its own card type; other cards leave the
      // cell blank rather than showing another type's value.
      ...fields.map((f) => (f.cardTypeId === card.cardType?.id ? (values[f.id] ?? "") : "")),
    ];
  });

  return [header, ...rows];
}

export function backlogFileName(boardName: string, now = new Date()): string {
  const slug = boardName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "board"}-backlog-${now.toISOString().slice(0, 10)}.csv`;
}
