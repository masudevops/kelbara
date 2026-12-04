"use client";

import { AlertTriangle, ArchiveRestore, RotateCw, Trash2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { timeAgo } from "@/lib/time";

/// Board settings → Archived cards. Anyone can restore; permanent delete
/// is admin-only and only offered here, never on a live card.
export function ArchivedCardsManager({ boardId, isAdmin }: { boardId: string; isAdmin: boolean }) {
  const confirm = useConfirm();
  const toast = useToast();
  const utils = trpc.useUtils();
  const { data: cards, isLoading, error } = trpc.card.listArchived.useQuery({ boardId });

  const { data: pendingCleanups } = trpc.card.pendingFileCleanups.useQuery({ boardId }, { enabled: isAdmin });

  const refresh = () => {
    utils.card.listArchived.invalidate({ boardId });
    utils.card.listByBoard.invalidate({ boardId });
    utils.card.pendingFileCleanups.invalidate({ boardId });
  };
  // Runs after the delete has committed; a failure leaves the cleanup
  // listed below with a Retry button.
  const cleanupFiles = trpc.card.cleanupFiles.useMutation({
    onSettled: refresh,
    onError: (err) => toast(err.message, "error"),
  });
  const setArchived = trpc.card.setArchived.useMutation({
    onSuccess: () => {
      refresh();
      toast("Card restored to its column.", "success");
    },
    onError: (err) => toast(err.message, "error"),
  });
  const deleteCard = trpc.card.delete.useMutation({
    onSuccess: ({ auditLogId, pendingFiles }) => {
      refresh();
      toast("Card permanently deleted.", "success");
      if (pendingFiles > 0) cleanupFiles.mutate({ auditLogId });
    },
    onError: (err) => toast(err.message, "error"),
  });

  return (
    <section>
      <h2 className="text-lg font-semibold text-ink">Archived cards</h2>
      <p className="mt-1 mb-4 text-sm text-ink-muted">
        Archived cards are hidden from the board, dashboards, search and reminders. Restoring puts a card back in
        its column.
      </p>

      {isAdmin && pendingCleanups && pendingCleanups.length > 0 && (
        <div className="mb-4 rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-danger">
            <AlertTriangle className="h-3.5 w-3.5" />
            Attachment files still to remove
          </p>
          <ul className="mt-2 space-y-1.5">
            {pendingCleanups.map((item) => (
              <li key={item.auditLogId} className="flex items-center justify-between gap-3 text-ink-muted">
                <span className="min-w-0 truncate">
                  {item.title} · {item.files} file{item.files === 1 ? "" : "s"} · deleted {timeAgo(item.deletedAt)}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={cleanupFiles.isPending}
                  onClick={() => cleanupFiles.mutate({ auditLogId: item.auditLogId })}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Retry
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isLoading && (
        <div className="space-y-2">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {error && <p className="text-sm text-danger">Couldn&apos;t load archived cards.</p>}
      {cards && cards.length === 0 && (
        <p className="rounded-md border border-dashed border-line px-3 py-4 text-sm text-ink-muted">
          No archived cards on this board.
        </p>
      )}

      {cards && cards.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {cards.map((card) => (
            <li key={card.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{card.title}</p>
                <p className="text-xs text-ink-muted">
                  {card.column.name}
                  {card.cardType && ` · ${card.cardType.name}`}
                  {card.archivedAt && ` · archived ${timeAgo(card.archivedAt)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={setArchived.isPending}
                  onClick={() => setArchived.mutate({ cardId: card.id, archived: false })}
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore
                </Button>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={deleteCard.isPending}
                    aria-label={`Delete "${card.title}" permanently`}
                    onClick={async () => {
                      if (
                        await confirm({
                          title: `Permanently delete "${card.title}"?`,
                          description:
                            "Its comments, checklist, attachments and custom field values are deleted too. Sub-tasks and cards it blocks are kept but unlinked. This can't be undone.",
                          confirmLabel: "Delete permanently",
                        })
                      ) {
                        deleteCard.mutate({ cardId: card.id, confirm: true });
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
