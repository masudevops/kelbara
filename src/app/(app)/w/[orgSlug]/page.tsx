import Link from "next/link";
import { Kanban, CircleDot, Ban, Clock, ArrowRight, LayoutDashboard } from "lucide-react";
import { requireServerCaller, getOrgBySlugOrNotFound } from "@/server/caller";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";

export default async function WorkspaceHome({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const caller = await requireServerCaller();
  const organization = await getOrgBySlugOrNotFound(caller, orgSlug);
  const stats = await caller.dashboard.stats({ organizationId: organization.id });

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <PageHeader
        title="Dashboard"
        actions={
          <Link
            href={`/w/${orgSlug}/boards`}
            className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-2 text-sm font-medium text-white dark:text-[#0B1F2E]"
          >
            View boards
            <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      {stats.length === 0 ? (
        <Panel className="flex flex-col items-center gap-3 border-dashed px-6 py-14 text-center">
          <LayoutDashboard className="h-8 w-8 text-ink-muted" />
          <div>
            <p className="text-sm font-medium text-ink">No boards yet</p>
            <p className="mt-1 text-sm text-ink-muted">
              Create a board to start tracking work here.
            </p>
          </div>
          <Link
            href={`/w/${orgSlug}/boards/new`}
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white dark:text-[#0B1F2E]"
          >
            Create your first board
          </Link>
        </Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {stats.map((board, i) => (
            <Link key={board.boardId} href={`/w/${orgSlug}/boards/${board.boardId}`}>
              <Panel className="p-4 transition-colors hover:border-accent/40">
                <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
                  <div className="flex items-center gap-2">
                    <Kanban className="h-4 w-4 text-ink-muted" />
                    <h2 className="font-medium text-ink">
                      {board.boardName}
                    </h2>
                  </div>
                  <span className="font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">
                    SHT.{String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <div className="mt-3 flex gap-5 text-sm">
                  <div className="flex items-center gap-1.5">
                    <CircleDot className="h-3.5 w-3.5 text-ink-muted" />
                    <span className="font-semibold text-ink">
                      {board.openCount}
                    </span>
                    <span className="text-xs text-ink-muted">Open</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Ban className="h-3.5 w-3.5 text-danger" />
                    <span className="font-semibold text-danger">
                      {board.blockedCount}
                    </span>
                    <span className="text-xs text-ink-muted">Blocked</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#D98324]" />
                    <span className="font-semibold text-[#D98324]">{board.overdueCount}</span>
                    <span className="text-xs text-ink-muted">Overdue</span>
                  </div>
                </div>
              </Panel>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
