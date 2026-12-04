import Link from "next/link";
import { Panel } from "@/components/ui/panel";
import { describeAuditLog } from "@/lib/auditLog";
import { timeAgo } from "@/lib/time";
import { cardHref, SectionTitle, type Overview } from "./shared";

export function RecentActivity({ orgSlug, activity }: { orgSlug: string; activity: Overview["activity"] }) {
  return (
    <section className="min-w-0">
      <SectionTitle eyebrow="Latest" title="Recent activity" />
      <Panel className="px-3.5">
        {activity.length === 0 ? (
          <p className="py-4 text-sm text-ink-muted">No activity yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {activity.map((entry) => (
              <li key={entry.id} className="py-2 text-sm">
                <p className="text-ink">
                  <span className="font-medium">{entry.actor?.fullName ?? entry.actor?.email ?? "Someone"}</span>{" "}
                  <span className="text-ink-muted">{describeAuditLog(entry)}</span>
                </p>
                {entry.card && (
                  <p className="truncate text-xs text-ink-muted">
                    <Link href={cardHref(orgSlug, entry.card)} className="text-ink hover:text-accent">
                      {entry.card.title}
                    </Link>{" "}
                    · {entry.card.board.name} · {timeAgo(entry.createdAt)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}
