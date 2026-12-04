"use client";

import { useState } from "react";
import { ChevronUp, ChevronDown, Trash2, Plus } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import {
  CATEGORY_LABEL,
  WORKFLOW_CATEGORIES,
  effectiveCategory,
  syncCategory,
  type WorkflowCategory,
} from "@/lib/workflow";
import { useToast } from "@/components/ui/toast";

type Column = {
  id: string;
  name: string;
  position: string;
  isDoneColumn: boolean;
  category: WorkflowCategory | null;
  isBlockedColumn: boolean;
  requiresApproval: boolean;
};

export function ColumnsManager({
  boardId,
  initialColumns,
  isAdmin,
}: {
  boardId: string;
  initialColumns: Column[];
  isAdmin: boolean;
}) {
  const utils = trpc.useUtils();
  const [columns, setColumns] = useState(initialColumns);

  async function refresh() {
    const board = await utils.board.byId.fetch({ boardId });
    setColumns(board.columns);
  }

  const createColumn = trpc.column.create.useMutation({ onSuccess: refresh });
  const updateColumn = trpc.column.update.useMutation({ onSuccess: refresh });
  const toast = useToast();

  /// Checkbox settings flip immediately (Epic 18 — the e2e run found they
  /// didn't reflect a click until the server answered), and roll back with
  /// a toast if the save fails (e.g. a member toggling the admin-only
  /// sign-off gate).
  function toggleSetting(
    columnId: string,
    patch: Partial<Pick<Column, "isBlockedColumn" | "category" | "requiresApproval">>,
  ) {
    setColumns((prev) => prev.map((c) => (c.id === columnId ? { ...c, ...patch, ...syncCategory(c, patch) } : c)));
    updateColumn.mutate(
      { columnId, ...patch },
      {
        onError: (err) => {
          void refresh();
          toast(err.data?.code === "FORBIDDEN" ? err.message : "Couldn't save that setting.", "error");
        },
      },
    );
  }
  const reorderColumn = trpc.column.reorder.useMutation({ onSuccess: refresh });
  const deleteColumn = trpc.column.delete.useMutation({ onSuccess: refresh });

  const [newColumnName, setNewColumnName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  function moveColumn(index: number, direction: -1 | 1) {
    const target = columns[index];
    if (!target) return;

    if (direction === -1) {
      if (index === 0) return;
      reorderColumn.mutate({
        columnId: target.id,
        beforePosition: columns[index - 2]?.position ?? null,
        afterPosition: columns[index - 1].position,
      });
    } else {
      if (index === columns.length - 1) return;
      reorderColumn.mutate({
        columnId: target.id,
        beforePosition: columns[index + 1].position,
        afterPosition: columns[index + 2]?.position ?? null,
      });
    }
  }

  return (
    <div className="space-y-6">
      <ul className="divide-y divide-line rounded-md border border-line">
        {columns.map((column, i) => (
          <li key={column.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center gap-3">
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => moveColumn(i, -1)}
                  disabled={i === 0}
                  className="text-ink-muted hover:text-ink disabled:opacity-30"
                  aria-label="Move up"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveColumn(i, 1)}
                  disabled={i === columns.length - 1}
                  className="text-ink-muted hover:text-ink disabled:opacity-30"
                  aria-label="Move down"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>

              {editingId === column.id ? (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateColumn.mutate({ columnId: column.id, name: editingName });
                    setEditingId(null);
                  }}
                >
                  <Input
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    autoFocus
                    onBlur={() => setEditingId(null)}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  className="flex-1 text-left text-sm font-medium text-ink"
                  onClick={() => {
                    setEditingId(column.id);
                    setEditingName(column.name);
                  }}
                >
                  {column.name}
                </button>
              )}

              <button
                type="button"
                onClick={() => deleteColumn.mutate({ columnId: column.id })}
                aria-label="Delete column"
                className="shrink-0 text-ink-muted hover:text-danger sm:hidden"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pl-[26px] sm:ml-auto sm:pl-0">
              <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                <Checkbox
                  checked={column.isBlockedColumn}
                  onChange={(e) => toggleSetting(column.id, { isBlockedColumn: e.target.checked })}
                />
                Blocked column
              </label>
              {/* Category drives completion and reporting; the column keeps
                  its own name. Completed and Cancelled close the task. */}
              <label
                className="flex items-center gap-1.5 text-xs text-ink-muted"
                title="What this column means for progress and reports, whatever it's called"
              >
                Category
                <Select
                  aria-label={`Category for ${column.name}`}
                  value={effectiveCategory(column) ?? ""}
                  onChange={(e) =>
                    toggleSetting(column.id, { category: (e.target.value || null) as WorkflowCategory | null })
                  }
                  className="h-7 w-auto py-0 text-xs"
                >
                  <option value="">Not set</option>
                  {WORKFLOW_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </label>
              {/* Admin-only on the server too (Epic 16) — a member who
                  could switch the gate off could skip the sign-off. */}
              <label
                className="flex items-center gap-1.5 text-xs text-ink-muted"
                title={
                  isAdmin
                    ? "Cards can only enter this column once their approver has signed off"
                    : "Only workspace admins can change this"
                }
              >
                <Checkbox
                  checked={column.requiresApproval}
                  disabled={!isAdmin}
                  onChange={(e) => toggleSetting(column.id, { requiresApproval: e.target.checked })}
                />
                Requires sign-off
              </label>

              <button
                type="button"
                onClick={() => deleteColumn.mutate({ columnId: column.id })}
                aria-label="Delete column"
                className="hidden shrink-0 text-ink-muted hover:text-danger sm:block"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {deleteColumn.error && (
        <p className="text-sm text-danger">{deleteColumn.error.message}</p>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newColumnName.trim()) return;
          createColumn.mutate({ boardId, name: newColumnName.trim() });
          setNewColumnName("");
        }}
      >
        <Input
          value={newColumnName}
          onChange={(e) => setNewColumnName(e.target.value)}
          placeholder="New column name"
        />
        <Button
          type="submit"
          className="flex w-auto items-center gap-1.5"
          disabled={createColumn.isPending}
        >
          <Plus className="h-4 w-4" />
          Add column
        </Button>
      </form>
    </div>
  );
}
