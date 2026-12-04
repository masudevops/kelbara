"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, LayoutDashboard, Plus, RotateCw } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { calendarDateIn, viewerTimeZone } from "@/lib/dashboard-metrics";
import { SummaryStrip } from "./SummaryStrip";
import { BoardOverview } from "./BoardOverview";
import { UpcomingDeadlines } from "./UpcomingDeadlines";
import { NeedsAttention } from "./NeedsAttention";
import { RecentActivity } from "./RecentActivity";
import { NewTaskDialog } from "./NewTaskDialog";

// Re-read when the tab becomes visible again, so a dashboard left open
// overnight moves on to the new day.
function subscribeToVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/// The viewer's time zone and calendar date. Client-only (null during
/// server rendering): the server doesn't know the viewer's time zone.
function useViewerToday() {
  const key = useSyncExternalStore(
    subscribeToVisibility,
    () => {
      const timeZone = viewerTimeZone();
      return `${timeZone}|${calendarDateIn(timeZone)}`;
    },
    () => null,
  );
  if (!key) return null;
  const [timeZone, today] = key.split("|");
  return { timeZone, today };
}

function LoadingState() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[74px]" />
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}

export function DashboardView({ organizationId, orgSlug }: { organizationId: string; orgSlug: string }) {
  const viewer = useViewerToday();
  const [creating, setCreating] = useState(false);
  const overview = trpc.dashboard.overview.useQuery(
    { organizationId, today: viewer?.today ?? "" },
    { enabled: !!viewer },
  );
  const data = overview.data;
  const hasBoards = !!data && data.boards.length > 0;

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        title="Dashboard"
        description="Open work across every board in this workspace."
        actions={
          <>
            {hasBoards && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" />
                New task
              </Button>
            )}
            <Link
              href={`/w/${orgSlug}/boards`}
              className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium text-ink hover:bg-subtle"
            >
              View boards
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      {overview.isError ? (
        <Panel className="flex flex-col items-start gap-3 p-5">
          <div>
            <p className="text-sm font-medium text-ink">Couldn&apos;t load the dashboard.</p>
            <p className="mt-1 text-sm text-ink-muted">{overview.error.message}</p>
          </div>
          <Button variant="secondary" onClick={() => overview.refetch()} disabled={overview.isFetching}>
            <RotateCw className="h-4 w-4" />
            Try again
          </Button>
        </Panel>
      ) : !data || !viewer ? (
        <LoadingState />
      ) : !hasBoards ? (
        <Panel className="flex flex-col items-center gap-3 border-dashed px-6 py-14 text-center">
          <LayoutDashboard className="h-8 w-8 text-ink-muted" />
          <div>
            <p className="text-sm font-medium text-ink">No boards yet</p>
            <p className="mt-1 text-sm text-ink-muted">Create a board to start tracking work here.</p>
          </div>
          <Link
            href={`/w/${orgSlug}/boards/new`}
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white dark:text-[#0B1F2E]"
          >
            Create your first board
          </Link>
        </Panel>
      ) : (
        <div className="space-y-8">
          <SummaryStrip totals={data.totals} />
          <BoardOverview orgSlug={orgSlug} boards={data.boards} />
          <div className="grid gap-8 lg:grid-cols-2">
            <UpcomingDeadlines orgSlug={orgSlug} tasks={data.upcoming} today={data.today} />
            <RecentActivity orgSlug={orgSlug} activity={data.activity} />
          </div>
          <NeedsAttention orgSlug={orgSlug} attention={data.attention} today={data.today} />
          <p className="text-xs text-ink-muted">
            Dates use your device&apos;s time zone ({viewer.timeZone}). Email reminders are sent on UTC dates.
          </p>
        </div>
      )}

      {creating && data && <NewTaskDialog orgSlug={orgSlug} boards={data.boards} onClose={() => setCreating(false)} />}
    </div>
  );
}
