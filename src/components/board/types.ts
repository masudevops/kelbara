import type { WorkflowCategory } from "@/lib/workflow";
export type BoardCard = {
  id: string;
  /// Human-readable task ID, e.g. "CON-001" (roadmap 2.2). Never changes.
  key: string;
  number: number;
  columnId: string;
  title: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  isBlocked: boolean;
  blockedReason: string | null;
  blockedByCard: { id: string; title: string } | null;
  location: string | null;
  // Server Components pass Date instances (RSC serialization preserves
  // them); the tRPC client hydrates the same field as a Date too, via
  // superjson — never actually a plain string, despite some Prisma
  // return-type printouts suggesting otherwise.
  startDate: Date | null;
  dueDate: Date | null;
  position: string;
  description: string | null;
  cardType: { id: string; name: string; color: string } | null;
  /// Board workstream (roadmap 2.3).
  workstream: { id: string; name: string; color: string } | null;
  assignees: {
    user: { id: string; email: string; fullName: string | null } | null;
    contact: { id: string; name: string } | null;
  }[];
  /// Responsible owner (roadmap 2.4): one of `assignees`; the rest are
  /// collaborators.
  owner: { id: string; email: string; fullName: string | null } | null;
  /// Tasks this one waits on (roadmap 2.5).
  dependsOn: {
    blocker: { id: string; key: string; title: string; archivedAt: Date | null; column: { isDoneColumn: boolean } };
  }[];
  labels: { label: { id: string; name: string; color: string } }[];
  checklistItems: { id: string; text: string; isDone: boolean }[];
  _count: { comments: number; attachments: number };
  parent: { id: string; title: string } | null;
  // Sign-off workflow (Epic 16).
  approverId: string | null;
  approvedAt: Date | null;
  children: { id: string; key: string; title: string; isBlocked: boolean; column: { name: string; isDoneColumn: boolean } }[];
};

export type BoardColumn = {
  id: string;
  name: string;
  isDoneColumn: boolean;
  /// Workflow category (roadmap 2.3); null = not set.
  category: WorkflowCategory | null;
  isBlockedColumn: boolean;
  requiresApproval: boolean;
  position: string;
  cards: BoardCard[];
};

export type CardTypeOption = { id: string; name: string; color: string };
export type WorkstreamOption = { id: string; name: string; color: string };
export type MemberOption = {
  userId: string;
  email: string;
  fullName: string | null;
  role?: "ADMIN" | "MEMBER";
};
export type LabelOption = { id: string; name: string; color: string };
export type ContactOption = { id: string; name: string; email: string | null; phone: string | null };

/// `color`: fill colour (bars, badge tints). `text`: theme-aware text and
/// icon colour with AA contrast in light and dark mode (globals.css).
export const PRIORITY_META: Record<
  BoardCard["priority"],
  { label: string; color: string; text: string }
> = {
  LOW: { label: "Low", color: "#55707D", text: "var(--priority-low)" },
  MEDIUM: { label: "Medium", color: "#1D5C8A", text: "var(--priority-medium)" },
  HIGH: { label: "High", color: "#D98324", text: "var(--priority-high)" },
  URGENT: { label: "Urgent", color: "#C1440E", text: "var(--priority-urgent)" },
};

/// The tasks a card still waits on: blockers that aren't done or archived.
export function openBlockers(card: Pick<BoardCard, "dependsOn">) {
  return card.dependsOn.map((d) => d.blocker).filter((b) => !b.archivedAt && !b.column.isDoneColumn);
}
