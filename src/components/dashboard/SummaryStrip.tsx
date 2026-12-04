import { Ban, CheckCircle2, CircleDot, Clock, Layers } from "lucide-react";
import type { ReactNode } from "react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";
import type { Overview } from "./shared";

function Tile({
  label,
  value,
  icon,
  tone,
  href,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone?: string;
  href?: string;
}) {
  const body = (
    <Panel className={cn("h-full p-3.5", href && "transition-colors hover:border-accent/40")}>
      <div className="flex items-center gap-1.5 text-xs text-ink-muted">
        {icon}
        {label}
      </div>
      <p className={cn("mt-1.5 text-2xl font-semibold tabular-nums text-ink", tone)}>{value}</p>
    </Panel>
  );
  return href ? (
    <a href={href} className="block" aria-label={`${label}: ${value}. Jump to the list below`}>
      {body}
    </a>
  ) : (
    body
  );
}

/// Workspace totals. Blocked and Overdue jump to their lists in "Needs
/// attention" below (same page), not to a filtered view.
export function SummaryStrip({ totals }: { totals: Overview["totals"] }) {
  return (
    <section aria-label="Workspace summary">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Tile label="Total tasks" value={totals.total} icon={<Layers className="h-3.5 w-3.5" />} />
        <Tile label="Open" value={totals.open} icon={<CircleDot className="h-3.5 w-3.5" />} />
        <Tile
          label="Completed"
          value={totals.completed}
          icon={<CheckCircle2 className="h-3.5 w-3.5 text-success" />}
          tone={totals.completed > 0 ? "text-success" : undefined}
        />
        <Tile
          label="Blocked"
          value={totals.blocked}
          icon={<Ban className="h-3.5 w-3.5 text-danger" />}
          tone={totals.blocked > 0 ? "text-danger" : undefined}
          href="#attention-blocked"
        />
        <Tile
          label="Overdue"
          value={totals.overdue}
          icon={<Clock className="h-3.5 w-3.5 text-[#D98324]" />}
          tone={totals.overdue > 0 ? "text-[#D98324]" : undefined}
          href="#attention-overdue"
        />
      </div>
      {(totals.notStarted > 0 || totals.inProgress > 0 || totals.inReview > 0) && (
        <p className="mt-2 text-xs text-ink-muted tabular-nums" aria-label="Open tasks by stage">
          Open by stage: {totals.notStarted} not started · {totals.inProgress} in progress · {totals.inReview} in review
          {totals.open - totals.notStarted - totals.inProgress - totals.inReview > 0 &&
            ` · ${totals.open - totals.notStarted - totals.inProgress - totals.inReview} in columns without a category`}
        </p>
      )}
      <p className="mt-2 text-xs text-ink-muted">
        {totals.cancelled > 0
          ? `Open + Completed + Cancelled (${totals.cancelled}) = Total. `
          : "Open + Completed = Total. "}
        Blocked and Overdue are open tasks and can overlap. Archived tasks aren&apos;t counted.
      </p>
    </section>
  );
}
