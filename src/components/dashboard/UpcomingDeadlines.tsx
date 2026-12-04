import { Ban } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { daysUntil, dueLabel } from "@/lib/dashboard-metrics";
import { assigneeNames, SectionTitle, TaskRow, type DashboardTask } from "./shared";

export function UpcomingDeadlines({ orgSlug, tasks, today }: { orgSlug: string; tasks: DashboardTask[]; today: string }) {
  return (
    <section className="min-w-0">
      <SectionTitle eyebrow="Next 7 days" title="Upcoming deadlines" />
      <Panel className="px-3.5">
        {tasks.length === 0 ? (
          <p className="py-4 text-sm text-ink-muted">Nothing open is due in the next 7 days.</p>
        ) : (
          <ul className="divide-y divide-line">
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                orgSlug={orgSlug}
                task={task}
                meta={assigneeNames(task)}
                trailing={
                  <>
                    <span className={daysUntil(task.dueDate!, today) === 0 ? "font-medium text-[#D98324]" : "text-ink-muted"}>
                      {dueLabel(task.dueDate!, today)}
                    </span>
                    {task.isBlocked && (
                      <span className="mt-0.5 flex items-center justify-end gap-1 text-danger">
                        <Ban className="h-3 w-3" /> Blocked
                      </span>
                    )}
                  </>
                }
              />
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}
