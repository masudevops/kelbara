"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Link2, X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";

type Linked = {
  id: string;
  key: string;
  title: string;
  boardId: string;
  archivedAt: Date | null;
  board: { name: string };
  column: { name: string; isDoneColumn: boolean };
};

const RELATIONS = {
  waitsOn: "Waits on",
  blocks: "Blocks",
  relates: "Related to",
} as const;

/// Task dependencies (roadmap 2.5) in the task panel: what this task waits
/// on, what waits on it, and related tasks, by task ID. Only tasks the
/// viewer can see are listed (RLS on both boards).
export function DependenciesSection({
  cardId,
  boardId,
  readOnly,
  onOpenCard,
  onChanged,
}: {
  cardId: string;
  boardId: string;
  readOnly: boolean;
  onOpenCard?: (cardId: string) => void;
  onChanged?: () => void;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const { data } = trpc.dependency.list.useQuery({ cardId });
  const [relation, setRelation] = useState<keyof typeof RELATIONS>("waitsOn");
  const [otherKey, setOtherKey] = useState("");
  const refresh = () => {
    void utils.dependency.list.invalidate({ cardId });
    void utils.card.byId.invalidate({ cardId });
    void utils.card.listByBoard.invalidate({ boardId });
    onChanged?.();
  };
  const add = trpc.dependency.add.useMutation({
    onSuccess: () => {
      setOtherKey("");
      refresh();
    },
    onError: (err) => toast(err.message, "error"),
  });
  const remove = trpc.dependency.remove.useMutation({
    onSuccess: refresh,
    onError: (err) => toast(err.message, "error"),
  });

  const groups: { label: string; items: { id: string; card: Linked }[] }[] = [
    { label: "Waits on", items: data?.waitingOn ?? [] },
    { label: "Blocks", items: data?.blocking ?? [] },
    { label: "Related", items: data?.related ?? [] },
  ];
  const openWaits = (data?.waitingOn ?? []).filter((d) => !d.card.column.isDoneColumn && !d.card.archivedAt).length;

  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 border-b border-line pb-1.5">
        <Link2 className="h-3.5 w-3.5 text-ink-muted" />
        <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Dependencies</h3>
        {openWaits > 0 && (
          <span className="ml-auto text-[11px] font-medium text-[#A35F12] dark:text-[#F0A848]">
            Waiting on {openWaits} open task{openWaits === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {groups.every((g) => g.items.length === 0) && <p className="mb-2 text-sm text-ink-muted">No dependencies.</p>}
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <div key={g.label} className="mb-2">
            <p className="mb-1 text-[11px] font-medium text-ink-muted">{g.label}</p>
            <ul className="space-y-1">
              {g.items.map(({ id, card }) => {
                const done = card.column.isDoneColumn;
                return (
                  <li key={id} className="flex items-center gap-2 text-sm">
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-label="Done" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-label="Open" />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCard?.(card.id)}
                      className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[12px] text-ink-muted hover:text-accent hover:underline"
                    >
                      {card.key}
                    </button>
                    <span className={done ? "min-w-0 truncate text-ink-muted line-through" : "min-w-0 truncate text-ink"}>
                      {card.title}
                    </span>
                    <span className="ml-auto shrink-0 text-[11px] text-ink-muted">
                      {card.boardId !== boardId ? `${card.board.name} · ` : ""}
                      {card.archivedAt ? "archived" : card.column.name}
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => remove.mutate({ dependencyId: id })}
                        aria-label={`Remove link to ${card.key}`}
                        className="shrink-0 rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-danger"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}

      {!readOnly && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (otherKey.trim()) add.mutate({ cardId, otherKey: otherKey.trim(), relation });
          }}
        >
          <div className="w-32">
            <Select
              aria-label="Dependency type"
              value={relation}
              onChange={(e) => setRelation(e.target.value as keyof typeof RELATIONS)}
            >
              {Object.entries(RELATIONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <Input
            value={otherKey}
            onChange={(e) => setOtherKey(e.target.value.toUpperCase())}
            placeholder="Task ID, e.g. CON-012"
            aria-label="Task ID to link"
            className="w-44 font-[family-name:var(--font-plex-mono)]"
          />
          <Button type="submit" variant="secondary" disabled={!otherKey.trim() || add.isPending}>
            Link
          </Button>
        </form>
      )}
    </div>
  );
}
