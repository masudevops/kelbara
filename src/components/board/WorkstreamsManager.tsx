"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";

/// New workstreams cycle through these so neighbours are easy to tell apart.
const PALETTE = ["#2F6F9F", "#B5651D", "#4E8A3E", "#8E4C9E", "#B23A48", "#2A8C8C", "#8A7A2E", "#5B6472"];

type Workstream = inferRouterOutputs<AppRouter>["workstream"]["list"][number];

/// Workstreams (roadmap 2.3) in board settings: board managers add, rename,
/// recolour, reorder and delete them. Deleting one only clears it from tasks.
export function WorkstreamsManager({
  boardId,
  initialWorkstreams,
}: {
  boardId: string;
  initialWorkstreams: Workstream[];
}) {
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const { data: workstreams = [] } = trpc.workstream.list.useQuery({ boardId }, { initialData: initialWorkstreams });

  const refresh = () => {
    void utils.workstream.list.invalidate({ boardId });
    void utils.card.listByBoard.invalidate({ boardId });
  };
  const create = trpc.workstream.create.useMutation({
    onSuccess: () => {
      setNewName("");
      setNewColor(PALETTE[(workstreams.length + 1) % PALETTE.length]);
      refresh();
    },
  });
  const update = trpc.workstream.update.useMutation({ onSuccess: refresh });
  const reorder = trpc.workstream.reorder.useMutation({ onSettled: refresh });
  const remove = trpc.workstream.delete.useMutation({ onSuccess: refresh });

  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(PALETTE[initialWorkstreams.length % PALETTE.length]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  function move(index: number, by: -1 | 1) {
    const ids = workstreams.map((w) => w.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    utils.workstream.list.setData({ boardId }, (rows) =>
      rows ? ids.map((id) => rows.find((r) => r.id === id)!).filter(Boolean) : rows,
    );
    reorder.mutate({ boardId, workstreamIds: ids });
  }

  const error = create.error ?? update.error ?? reorder.error ?? remove.error;

  return (
    <div>
      <h2 className="mb-1 text-sm font-semibold text-ink">Workstreams</h2>
      <p className="mb-3 text-sm text-ink-muted">
        Streams of work on this board, such as trades, phases or areas. Each task can belong to one. Use them to filter
        and group the board and list.
      </p>

      <ul className="divide-y divide-line rounded-md border border-line">
        {workstreams.map((w, i) => (
          <li key={w.id} className="flex items-center gap-3 px-4 py-3">
            <input
              type="color"
              value={w.color}
              onChange={(e) => update.mutate({ workstreamId: w.id, color: e.target.value })}
              className="h-6 w-6 shrink-0 cursor-pointer rounded border border-line bg-transparent"
              aria-label={`${w.name} colour`}
            />
            {editingId === w.id ? (
              <form
                className="flex flex-1 gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (editingName.trim() && editingName.trim() !== w.name) {
                    update.mutate({ workstreamId: w.id, name: editingName.trim() });
                  }
                  setEditingId(null);
                }}
              >
                <Input
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  aria-label={`Rename ${w.name}`}
                  maxLength={40}
                  autoFocus
                  onBlur={() => setEditingId(null)}
                  onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}
                />
              </form>
            ) : (
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-sm font-medium text-ink"
                title="Rename"
                onClick={() => {
                  setEditingId(w.id);
                  setEditingName(w.name);
                }}
              >
                {w.name}
              </button>
            )}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => move(i, -1)}
                disabled={i === 0 || reorder.isPending}
                aria-label={`Move ${w.name} up`}
                className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => move(i, 1)}
                disabled={i === workstreams.length - 1 || reorder.isPending}
                aria-label={`Move ${w.name} down`}
                className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink disabled:opacity-30"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (
                    await confirm({
                      title: `Delete "${w.name}"?`,
                      description: "Its tasks stay on the board without a workstream.",
                    })
                  ) {
                    remove.mutate({ workstreamId: w.id });
                  }
                }}
                aria-label={`Delete ${w.name}`}
                className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-danger"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
        {workstreams.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">No workstreams yet.</li>}
      </ul>
      {error && <p className="mt-2 text-sm text-danger">{error.message}</p>}

      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) create.mutate({ boardId, name: newName.trim(), color: newColor });
        }}
      >
        <input
          type="color"
          value={newColor}
          onChange={(e) => setNewColor(e.target.value)}
          className="h-9 w-9 shrink-0 cursor-pointer rounded border border-line bg-transparent"
          aria-label="New workstream colour"
        />
        <Input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New workstream, e.g. Electrical"
          aria-label="New workstream name"
          maxLength={40}
        />
        <Button type="submit" className="flex w-auto items-center gap-1.5" disabled={create.isPending || !newName.trim()}>
          <Plus className="h-4 w-4" />
          Add
        </Button>
      </form>
    </div>
  );
}
