/// CSV import (roadmap 2.8): turns raw spreadsheet rows into validated task
/// drafts. Pure, so it's unit-tested in tests/unit/csv-import.test.ts; the
/// router loads the lookups and does the writes.
///
/// Nothing is ever created implicitly: an unknown status, type, label or
/// person is an error on that row, and any error stops the whole import.

export const IMPORT_FIELDS = [
  "title",
  "status",
  "type",
  "workstream",
  "priority",
  "owner",
  "assignees",
  "labels",
  "startDate",
  "dueDate",
  "blocked",
  "blockedReason",
  "location",
  "description",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportRow = Partial<Record<ImportField, string>>;

export const MAX_IMPORT_ROWS = 200;

type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type ImportLookups = {
  /// Board columns in board order.
  columns: { id: string; name: string; isDoneColumn: boolean; requiresApproval: boolean }[];
  cardTypes: { id: string; name: string }[];
  workstreams: { id: string; name: string }[];
  labels: { id: string; name: string }[];
  /// Workspace members who can see this board.
  people: { userId: string; email: string; fullName: string | null }[];
  contacts: { id: string; name: string }[];
};

export type ImportDraft = {
  title: string;
  columnId: string;
  cardTypeId: string | null;
  workstreamId: string | null;
  priority: Priority;
  ownerId: string | null;
  assignees: ({ userId: string } | { contactId: string })[];
  labelIds: string[];
  startDate: Date | null;
  dueDate: Date | null;
  isBlocked: boolean | null;
  blockedReason: string | null;
  location: string | null;
  description: string | null;
};

export type ImportResult = {
  drafts: ImportDraft[];
  /// 1-based data row number (row 1 = first row after the header).
  errors: { row: number; message: string }[];
};

const PRIORITIES: Record<string, Priority> = { low: "LOW", medium: "MEDIUM", high: "HIGH", urgent: "URGENT" };
const YES = new Set(["yes", "y", "true", "1", "blocked"]);
const NO = new Set(["no", "n", "false", "0", ""]);

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const list = (s: string | undefined) =>
  (s ?? "")
    .split(/[;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/// "YYYY-MM-DD" only: day-first and month-first dates are ambiguous.
function parseDate(raw: string | undefined): Date | null | "invalid" {
  const v = raw?.trim();
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return "invalid";
  const d = new Date(`${v}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? "invalid" : d;
}

export function resolveImportRows(rows: ImportRow[], lookups: ImportLookups): ImportResult {
  const errors: ImportResult["errors"] = [];
  const drafts: ImportDraft[] = [];

  const byName = <T extends { name: string }>(items: T[]) => {
    const map = new Map<string, T>();
    for (const item of items) map.set(norm(item.name), item);
    return map;
  };
  const columns = byName(lookups.columns);
  const types = byName(lookups.cardTypes);
  const workstreams = byName(lookups.workstreams);
  const labels = byName(lookups.labels);
  const contacts = byName(lookups.contacts);
  const defaultColumn = lookups.columns.find((c) => !c.isDoneColumn && !c.requiresApproval) ?? lookups.columns[0];

  // A person is matched by email, or by full name when exactly one member
  // has it (two people called "Sam" must be told apart by email).
  const findPerson = (raw: string): { userId: string } | "ambiguous" | null => {
    const key = norm(raw);
    const byEmail = lookups.people.find((p) => p.email.toLowerCase() === key);
    if (byEmail) return { userId: byEmail.userId };
    const named = lookups.people.filter((p) => p.fullName && norm(p.fullName) === key);
    if (named.length > 1) return "ambiguous";
    return named[0] ? { userId: named[0].userId } : null;
  };

  rows.forEach((row, index) => {
    const n = index + 1;
    const fail = (message: string) => errors.push({ row: n, message });
    const before = errors.length;

    const title = row.title?.trim() ?? "";
    if (!title) fail("Title is required.");
    else if (title.length > 200) fail("Title is longer than 200 characters.");

    let column = defaultColumn;
    if (row.status?.trim()) {
      const found = columns.get(norm(row.status));
      if (!found) fail(`Status "${row.status.trim()}" isn't a column on this board.`);
      else if (found.requiresApproval) fail(`"${found.name}" needs sign-off, so tasks can't be imported straight into it.`);
      else column = found;
    }

    let cardTypeId: string | null = null;
    if (row.type?.trim()) {
      const found = types.get(norm(row.type));
      if (!found) fail(`Type "${row.type.trim()}" doesn't exist on this board.`);
      else cardTypeId = found.id;
    }

    let workstreamId: string | null = null;
    if (row.workstream?.trim()) {
      const found = workstreams.get(norm(row.workstream));
      if (!found) fail(`Workstream "${row.workstream.trim()}" doesn't exist on this board.`);
      else workstreamId = found.id;
    }

    let priority: Priority = "MEDIUM";
    if (row.priority?.trim()) {
      const found = PRIORITIES[norm(row.priority)];
      if (!found) fail(`Priority "${row.priority.trim()}" should be Low, Medium, High or Urgent.`);
      else priority = found;
    }

    const assignees: ImportDraft["assignees"] = [];
    const addAssignee = (a: { userId: string } | { contactId: string }) => {
      const id = "userId" in a ? a.userId : a.contactId;
      if (!assignees.some((x) => ("userId" in x ? x.userId : x.contactId) === id)) assignees.push(a);
    };
    for (const raw of list(row.assignees)) {
      // Exports mark external contacts "Name (contact)".
      const contactName = /^(.*)\s+\(contact\)$/i.exec(raw)?.[1];
      if (contactName) {
        const contact = contacts.get(norm(contactName));
        if (contact) addAssignee({ contactId: contact.id });
        else fail(`Contact "${contactName}" doesn't exist in this workspace.`);
        continue;
      }
      const person = findPerson(raw);
      if (person === "ambiguous") fail(`More than one member is called "${raw}". Use their email.`);
      else if (person) addAssignee(person);
      else {
        const contact = contacts.get(norm(raw));
        if (contact) addAssignee({ contactId: contact.id });
        else fail(`"${raw}" isn't a member who can see this board, or a workspace contact.`);
      }
    }

    let ownerId: string | null = null;
    if (row.owner?.trim()) {
      const person = findPerson(row.owner);
      if (person === "ambiguous") fail(`More than one member is called "${row.owner.trim()}". Use their email.`);
      else if (!person) fail(`Owner "${row.owner.trim()}" isn't a member who can see this board.`);
      else {
        ownerId = person.userId;
        addAssignee(person); // the owner is always an assignee
      }
    }

    const labelIds: string[] = [];
    for (const raw of list(row.labels)) {
      const found = labels.get(norm(raw));
      if (!found) fail(`Label "${raw}" doesn't exist. Create it first, then import.`);
      else if (!labelIds.includes(found.id)) labelIds.push(found.id);
    }

    const startDate = parseDate(row.startDate);
    const dueDate = parseDate(row.dueDate);
    if (startDate === "invalid") fail(`Start date "${row.startDate?.trim()}" should look like 2026-12-31.`);
    if (dueDate === "invalid") fail(`Due date "${row.dueDate?.trim()}" should look like 2026-12-31.`);
    if (startDate instanceof Date && dueDate instanceof Date && startDate > dueDate) {
      fail("Start date is after the due date.");
    }

    let isBlocked: boolean | null = null;
    const blockedRaw = norm(row.blocked ?? "");
    if (YES.has(blockedRaw)) isBlocked = true;
    else if (row.blocked !== undefined && !NO.has(blockedRaw)) fail(`Blocked "${row.blocked.trim()}" should be Yes or No.`);
    else if (row.blocked !== undefined) isBlocked = false;

    const blockedReason = row.blockedReason?.trim() || null;
    if (blockedReason && blockedReason.length > 500) fail("Blocked reason is longer than 500 characters.");
    const location = row.location?.trim() || null;
    if (location && location.length > 200) fail("Location is longer than 200 characters.");
    const description = row.description?.trim() || null;
    if (description && description.length > 10_000) fail("Description is longer than 10,000 characters.");

    if (errors.length === before && column) {
      drafts.push({
        title,
        columnId: column.id,
        cardTypeId,
        workstreamId,
        priority,
        ownerId,
        assignees,
        labelIds,
        startDate: startDate instanceof Date ? startDate : null,
        dueDate: dueDate instanceof Date ? dueDate : null,
        isBlocked,
        blockedReason: isBlocked ? blockedReason : null,
        location,
        description,
      });
    }
  });

  if (!defaultColumn) errors.unshift({ row: 0, message: "This board has no columns." });
  return { drafts, errors };
}

/// Header → field, for the column-mapping step. Matches the export's
/// headers (so an exported file round-trips) and a few common synonyms.
const HEADER_ALIASES: Record<string, ImportField> = {
  title: "title",
  name: "title",
  task: "title",
  summary: "title",
  status: "status",
  column: "status",
  stage: "status",
  type: "type",
  "card type": "type",
  workstream: "workstream",
  stream: "workstream",
  trade: "workstream",
  priority: "priority",
  owner: "owner",
  "responsible owner": "owner",
  assignees: "assignees",
  assignee: "assignees",
  collaborators: "assignees",
  labels: "labels",
  label: "labels",
  tags: "labels",
  "start date": "startDate",
  start: "startDate",
  "due date": "dueDate",
  due: "dueDate",
  blocked: "blocked",
  "blocked reason": "blockedReason",
  location: "location",
  "location / zone": "location",
  description: "description",
  notes: "description",
};

export function guessField(header: string): ImportField | null {
  return HEADER_ALIASES[norm(header)] ?? null;
}
