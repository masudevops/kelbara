import type { BoardCard } from "./types";

export type Assignee = BoardCard["assignees"][number];

export function assigneeId(a: Assignee): string {
  return a.user?.id ?? a.contact!.id;
}

export function assigneeName(a: Assignee): string {
  if (a.user) return a.user.fullName ?? a.user.email;
  return `${a.contact!.name} (contact)`;
}

export function assigneeInitial(a: Assignee): string {
  return assigneeName(a).charAt(0).toUpperCase();
}

/// Owner first, then collaborators in their existing order (roadmap 2.4).
export function ownerFirst(card: Pick<BoardCard, "assignees" | "owner">): Assignee[] {
  const ownerId = card.owner?.id;
  if (!ownerId) return card.assignees;
  return [...card.assignees].sort((a, b) => Number(b.user?.id === ownerId) - Number(a.user?.id === ownerId));
}

/// Everyone on the task except the owner.
export function collaborators(card: Pick<BoardCard, "assignees" | "owner">): Assignee[] {
  return card.assignees.filter((a) => !card.owner || a.user?.id !== card.owner.id);
}
