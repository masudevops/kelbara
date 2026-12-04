import type { ReactNode } from "react";
import { Ban, BadgeCheck, Clock, UserX } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { dueLabel } from "@/lib/dashboard-metrics";
import { timeAgo } from "@/lib/time";
import { assigneeNames, SectionTitle, TaskRow, type Overview } from "./shared";

function Group({
  id,
  icon,
  title,
  count,
  shown,
  empty,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  count: number;
  shown: number;
  empty: string;
  children: ReactNode;
}) {
  return (
    <Panel id={id} className="min-w-0 scroll-mt-6 px-3.5 py-3">
      <h3 className="flex items-center gap-1.5 text-sm font-medium text-ink">
        {icon}
        {title}
        <span className="ml-auto font-[family-name:var(--font-plex-mono)] text-xs text-ink-muted tabular-nums">
          {count}
        </span>
      </h3>
      {count === 0 ? (
        <p className="pt-2 text-sm text-ink-muted">{empty}</p>
      ) : (
        <>
          <ul className="divide-y divide-line">{children}</ul>
          {count > shown && (
            <p className="pt-1 text-xs text-ink-muted">
              Showing {shown} of {count}. Open each board to see the rest.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

/// Open tasks that need someone to act. A task can appear in more than
/// one group (e.g. blocked and overdue).
export function NeedsAttention({
  orgSlug,
  attention,
  today,
}: {
  orgSlug: string;
  attention: Overview["attention"];
  today: string;
}) {
  const { overdue, blocked, unassigned, awaitingSignoff } = attention;
  return (
    <section>
      <SectionTitle id="needs-attention" eyebrow="Open tasks" title="Needs attention" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Group
          id="attention-overdue"
          icon={<Clock className="h-3.5 w-3.5 text-[#D98324]" />}
          title="Overdue"
          count={overdue.count}
          shown={overdue.items.length}
          empty="Nothing is overdue."
        >
          {overdue.items.map((task) => (
            <TaskRow
              key={task.id}
              orgSlug={orgSlug}
              task={task}
              meta={assigneeNames(task)}
              trailing={<span className="text-[#D98324]">{dueLabel(task.dueDate!, today)}</span>}
            />
          ))}
        </Group>

        <Group
          id="attention-blocked"
          icon={<Ban className="h-3.5 w-3.5 text-danger" />}
          title="Blocked"
          count={blocked.count}
          shown={blocked.items.length}
          empty="Nothing is blocked."
        >
          {blocked.items.map((task) => (
            <TaskRow
              key={task.id}
              orgSlug={orgSlug}
              task={task}
              meta={task.blockedReason || "No reason given"}
              trailing={
                <span className="text-ink-muted">
                  {task.blockedSince ? `since ${timeAgo(task.blockedSince)}` : "since: not recorded"}
                </span>
              }
            />
          ))}
        </Group>

        <Group
          id="attention-unassigned"
          icon={<UserX className="h-3.5 w-3.5 text-ink-muted" />}
          title="Unassigned"
          count={unassigned.count}
          shown={unassigned.items.length}
          empty="Every open task has someone on it."
        >
          {unassigned.items.map((task) => (
            <TaskRow
              key={task.id}
              orgSlug={orgSlug}
              task={task}
              meta={task.dueDate ? dueLabel(task.dueDate, today) : "No due date"}
            />
          ))}
        </Group>

        <Group
          id="attention-signoff"
          icon={<BadgeCheck className="h-3.5 w-3.5 text-violet" />}
          title="Awaiting sign-off"
          count={awaitingSignoff.count}
          shown={awaitingSignoff.items.length}
          empty="No tasks are waiting for sign-off."
        >
          {awaitingSignoff.items.map((task) => (
            <TaskRow
              key={task.id}
              orgSlug={orgSlug}
              task={task}
              meta={`Approver: ${task.approver?.fullName ?? task.approver?.email ?? "unknown"}`}
            />
          ))}
        </Group>
      </div>
    </section>
  );
}
