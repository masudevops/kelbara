"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check } from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { timeAgo } from "@/lib/time";

export function NotificationBell({
  organizationId,
  orgSlug,
}: {
  organizationId: string;
  orgSlug: string;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);

  const { data: unreadCount } = trpc.notification.unreadCount.useQuery(
    { organizationId },
    { refetchInterval: 20_000 },
  );
  const { data: notifications } = trpc.notification.list.useQuery(
    { organizationId },
    { enabled: open },
  );

  const markRead = trpc.notification.markRead.useMutation({
    onSuccess: () => {
      utils.notification.unreadCount.invalidate({ organizationId });
      utils.notification.list.invalidate({ organizationId });
    },
  });
  const markAllRead = trpc.notification.markAllRead.useMutation({
    onSuccess: () => {
      utils.notification.unreadCount.invalidate({ organizationId });
      utils.notification.list.invalidate({ organizationId });
    },
  });

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-md p-1.5 text-ink-muted hover:bg-subtle"
        aria-label="Notifications"
      >
        <Bell className="h-4.5 w-4.5" />
        {!!unreadCount && unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 z-50 mt-1 w-80 rounded-md border border-line bg-surface shadow-lg">
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <span className="text-xs font-semibold text-ink">
                Notifications
              </span>
              {!!unreadCount && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllRead.mutate({ organizationId })}
                  className="flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <Check className="h-3 w-3" />
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {notifications?.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-ink-muted">
                  No notifications yet.
                </p>
              )}
              {notifications?.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.readAt) markRead.mutate({ notificationId: n.id });
                    setOpen(false);
                    if (n.card) {
                      router.push(`/w/${orgSlug}/boards/${n.card.boardId}?card=${n.card.id}`);
                    }
                  }}
                  className={cn(
                    "block w-full border-b border-line px-3 py-2.5 text-left last:border-0 hover:bg-subtle",
                    !n.readAt && "bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10",
                  )}
                >
                  <div className="flex items-start gap-2">
                    {!n.readAt && (
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-ink">{n.message}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {timeAgo(new Date(n.createdAt))}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
