"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { cardHref, type DashboardBoard } from "./shared";

/// Just what the dialog needs, so board pages can pass their own board.
export type NewTaskBoard = Pick<DashboardBoard, "id" | "name" | "columns">;

/// Columns a new task can start in: gated (sign-off) columns refuse a
/// brand-new card, so they're not offered. A Done column is offered but
/// never the default.
function startColumns(board: NewTaskBoard | undefined) {
  return (board?.columns ?? []).filter((c) => !c.requiresApproval);
}
function defaultColumnId(board: NewTaskBoard | undefined) {
  const columns = startColumns(board);
  return (columns.find((c) => !c.isDoneColumn) ?? columns[0])?.id ?? "";
}

/// Quick "new task" from the dashboard. Boards without columns (e.g. a
/// Blank board) can't hold a task yet; they're shown but disabled, with a
/// link to add a column. Nothing is created behind the user's back.
export function NewTaskDialog({
  orgSlug,
  boards,
  onClose,
  onCreated,
}: {
  orgSlug: string;
  boards: NewTaskBoard[];
  onClose: () => void;
  /// Called after the card exists, before navigating to it.
  onCreated?: () => void;
}) {
  const router = useRouter();
  const usable = boards.filter((b) => startColumns(b).length > 0);
  const [boardId, setBoardId] = useState(usable[0]?.id ?? "");
  const board = boards.find((b) => b.id === boardId);
  const [columnId, setColumnId] = useState(defaultColumnId(board));
  const [title, setTitle] = useState("");

  const create = trpc.card.create.useMutation({
    onSuccess: (card) => {
      onCreated?.();
      onClose();
      router.push(cardHref(orgSlug, card));
    },
  });

  const columnless = boards.filter((b) => b.columns.length === 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-24 motion-safe:animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-task-title"
        className="w-full max-w-md rounded-lg border border-line bg-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="new-task-title" className="text-base font-semibold text-ink">
            New task
          </h2>
          <button onClick={onClose} className="rounded p-1 text-ink-muted hover:bg-line/50" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {usable.length === 0 ? (
          <div className="space-y-3 text-sm text-ink-muted">
            <p>
              {boards.length === 1
                ? "This board has no column a new task can start in yet."
                : "None of your boards has a column a new task can start in yet."}
            </p>
            {boards[0] && (
              <Link href={`/w/${orgSlug}/boards/${boards[0].id}/settings`} className="font-medium text-accent hover:underline">
                {boards.length === 1 ? "Add a column in board settings" : `Add a column to ${boards[0].name}`}
              </Link>
            )}
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim() || !boardId || !columnId) return;
              create.mutate({ boardId, columnId, title: title.trim() });
            }}
          >
            <Field label="Title" htmlFor="new-task-name">
              <Input
                id="new-task-name"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs doing?"
                maxLength={200}
              />
            </Field>
            <Field label="Board" htmlFor="new-task-board">
              <Select
                id="new-task-board"
                value={boardId}
                onChange={(e) => {
                  const next = boards.find((b) => b.id === e.target.value);
                  setBoardId(e.target.value);
                  setColumnId(defaultColumnId(next));
                }}
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id} disabled={startColumns(b).length === 0}>
                    {b.name}
                    {b.columns.length === 0 ? " (no columns yet)" : startColumns(b).length === 0 ? " (no starting column)" : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Column" htmlFor="new-task-column">
              <Select id="new-task-column" value={columnId} onChange={(e) => setColumnId(e.target.value)}>
                {startColumns(board).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            {columnless.length > 0 && (
              <p className="text-xs text-ink-muted">
                {columnless.map((b) => b.name).join(", ")} {columnless.length === 1 ? "has" : "have"} no columns yet. Add
                one in board settings to put tasks there.
              </p>
            )}
            {create.error && <p className="text-sm text-danger">{create.error.message}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim() || !columnId || create.isPending}>
                {create.isPending ? "Creating…" : "Create task"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
