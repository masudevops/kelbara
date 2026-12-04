"use client";

import { useState } from "react";
import { Hash } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

/// Board settings → Task IDs (roadmap 2.2). Managers can change the prefix
/// for new tasks; existing IDs never change.
export function TaskIdPrefix({
  boardId,
  prefix,
  nextNumber,
  canManage,
}: {
  boardId: string;
  prefix: string;
  nextNumber: number;
  canManage: boolean;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(prefix);
  const [current, setCurrent] = useState(prefix);
  const save = trpc.board.setKeyPrefix.useMutation({
    onSuccess: (board) => {
      setCurrent(board.keyPrefix);
      setDraft(board.keyPrefix);
      toast(`New tasks will be ${board.keyPrefix}-…`, "success");
    },
    onError: (err) => toast(err.message, "error"),
  });
  const example = `${(draft || current).toUpperCase()}-${nextNumber < 1000 ? String(nextNumber).padStart(3, "0") : nextNumber}`;

  return (
    <section>
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
        <Hash className="h-4 w-4" />
        Task IDs
      </h2>
      <p className="mb-3 text-sm text-ink-muted">
        Every task gets a permanent ID. The next one here is{" "}
        <span className="font-[family-name:var(--font-plex-mono)] text-ink">{example}</span>. Changing the prefix only
        affects new tasks.
      </p>
      {canManage && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim().toUpperCase() !== current) save.mutate({ boardId, prefix: draft });
          }}
        >
          <label htmlFor="task-id-prefix" className="text-sm text-ink-muted">
            Prefix
          </label>
          <Input
            id="task-id-prefix"
            value={draft}
            maxLength={5}
            onChange={(e) => setDraft(e.target.value.toUpperCase())}
            className="w-28 font-[family-name:var(--font-plex-mono)] uppercase"
          />
          <Button type="submit" variant="secondary" disabled={save.isPending || draft.trim().toUpperCase() === current}>
            Save
          </Button>
        </form>
      )}
    </section>
  );
}
