"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

export function DeleteBoardButton({
  boardId,
  boardName,
  orgSlug,
}: {
  boardId: string;
  boardName: string;
  orgSlug: string;
}) {
  const confirm = useConfirm();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const archiveBoard = trpc.board.archive.useMutation({
    onSuccess: () => router.push(`/w/${orgSlug}/boards`),
    onError: (err) => setError(err.message),
  });

  return (
    <div className="mt-10 rounded-lg border border-danger/30 bg-[#C1440E]/5 p-4 dark:bg-[#E8703A]/10">
      <h2 className="text-sm font-semibold text-danger">Danger zone</h2>
      <p className="mt-1 mb-3 text-sm text-ink-muted">
        Deleting a board removes it from the boards list for everyone. This can&apos;t be undone from
        the UI.
      </p>
      <Button
        variant="danger"
        disabled={archiveBoard.isPending}
        onClick={async () => {
          if (await confirm({ title: `Delete "${boardName}"?`, description: "This can't be undone." })) {
            archiveBoard.mutate({ boardId });
          }
        }}
      >
        <Trash2 className="h-4 w-4" />
        {archiveBoard.isPending ? "Deleting..." : "Delete board"}
      </Button>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
