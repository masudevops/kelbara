import Link from "next/link";
import type { ReactNode } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";

export type Overview = inferRouterOutputs<AppRouter>["dashboard"]["overview"];
export type DashboardBoard = Overview["boards"][number];
export type DashboardTask = Overview["upcoming"][number];

export function cardHref(orgSlug: string, card: { id: string; boardId: string }) {
  return `/w/${orgSlug}/boards/${card.boardId}?card=${card.id}`;
}

export function assigneeNames(task: Pick<DashboardTask, "assignees">): string {
  const names = task.assignees.map((a) => a.user?.fullName ?? a.user?.email ?? a.contact?.name).filter(Boolean);
  if (names.length === 0) return "Unassigned";
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

/// Section heading in the blueprint style: mono eyebrow + title.
export function SectionTitle({ id, eyebrow, title, aside }: { id?: string; eyebrow: string; title: string; aside?: ReactNode }) {
  return (
    <div id={id} className="mb-3 flex scroll-mt-6 items-end justify-between gap-3 border-b border-line pb-2">
      <div>
        <p className="font-[family-name:var(--font-plex-mono)] text-[11px] tracking-wider text-ink-muted uppercase">
          {eyebrow}
        </p>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

/// One task row: title links to the card on its board.
export function TaskRow({
  orgSlug,
  task,
  meta,
  trailing,
}: {
  orgSlug: string;
  task: Pick<DashboardTask, "id" | "boardId" | "title" | "board">;
  meta: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <Link href={cardHref(orgSlug, task)} className="block truncate text-sm font-medium text-ink hover:text-accent">
          {task.title}
        </Link>
        <p className="truncate text-xs text-ink-muted">
          {task.board.name} · {meta}
        </p>
      </div>
      {trailing && <div className="shrink-0 text-right text-xs">{trailing}</div>}
    </li>
  );
}
