import Link from "next/link";
import { Kanban } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { boardProgress } from "@/lib/dashboard-metrics";
import { SectionTitle, type DashboardBoard } from "./shared";

function Progress({ board }: { board: DashboardBoard }) {
  const progress = boardProgress(board, board.hasDoneColumn);
  if (progress.kind === "empty") {
    return <p className="text-xs text-ink-muted">No tasks yet</p>;
  }
  if (progress.kind === "no-done-column") {
    return (
      <p className="text-xs text-ink-muted">
        {board.total} task{board.total === 1 ? "" : "s"} · no Completed column, so nothing counts as completed
      </p>
    );
  }
  return (
    <div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-label={`${board.name}: ${progress.percent}% of tasks done`}
      >
        <div className="h-full bg-success" style={{ width: `${progress.percent}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        <span className="font-medium text-ink">{progress.percent}%</span> of tasks done · {board.completed} of{" "}
        {board.total - board.cancelled}
        {board.cancelled > 0 && ` (${board.cancelled} cancelled not counted)`}
        {progress.allDone && " (all current tasks are done)"}
      </p>
    </div>
  );
}

/// Per-board task completion. This measures tasks on the board, not the
/// project: a board at 100% only means every task currently on it is done.
export function BoardOverview({ orgSlug, boards }: { orgSlug: string; boards: DashboardBoard[] }) {
  return (
    <section>
      <SectionTitle eyebrow="Boards" title="Board overview" aside={<span className="text-xs text-ink-muted">Task completion</span>} />
      <div className="grid gap-3 sm:grid-cols-2">
        {boards.map((board) => (
          <Link key={board.id} href={`/w/${orgSlug}/boards/${board.id}`} className="block min-w-0">
            <Panel className="h-full p-3.5 transition-colors hover:border-accent/40">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Kanban className="h-4 w-4 shrink-0 text-ink-muted" />
                  <h3 className="truncate text-sm font-medium text-ink">{board.name}</h3>
                </div>
                <div className="flex shrink-0 gap-3 text-xs text-ink-muted tabular-nums">
                  <span title="Open tasks">{board.open} open</span>
                  {board.blocked > 0 && <span className="text-danger">{board.blocked} blocked</span>}
                  {board.overdue > 0 && <span className="text-[#D98324]">{board.overdue} overdue</span>}
                </div>
              </div>
              <Progress board={board} />
            </Panel>
          </Link>
        ))}
      </div>
    </section>
  );
}
