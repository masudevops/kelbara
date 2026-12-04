"use client";

import { useState } from "react";
import { ChevronsLeftRight, ChevronsRightLeft, Plus } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { cn } from "@/lib/utils";
import { CardPreview, type CardQuickActionsContext, type Density } from "./CardPreview";
import { groupCardsByBand, cardsInBand, type GroupBy, type Band } from "./swimlanes";
import type { BoardColumn } from "./types";

export function Column({
  column,
  groupBy,
  bands,
  onOpenCard,
  onAddCard,
  highlighted,
  collapsed = false,
  onToggleCollapse,
  density = "comfortable",
  quickActions,
  filtered = false,
  canAdd = true,
}: {
  column: BoardColumn;
  groupBy: GroupBy;
  bands: Band[];
  onOpenCard: (cardId: string) => void;
  onAddCard: (columnId: string, title: string) => void;
  /// Briefly true right after a click on BoardProgressBar.tsx's segment
  /// for this column — a flash to draw the eye, not a persistent state.
  highlighted?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  density?: Density;
  quickActions?: CardQuickActionsContext;
  /// Board filters are active, so an empty column may just be filtered out.
  filtered?: boolean;
  canAdd?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");

  function submit() {
    const trimmed = title.trim();
    if (trimmed) {
      onAddCard(column.id, trimmed);
    }
    setTitle("");
    setAdding(false);
  }

  // One SortableContext for the whole column, ordered to match the
  // rendered (band-grouped) layout — dnd-kit's neighbor-based
  // interactions (and Board.tsx's own before/after position math) both
  // rely on `items` order agreeing with what's visually adjacent.
  const orderedCards = groupCardsByBand(column.cards, bands, groupBy);
  const count = String(column.cards.length).padStart(2, "0");

  // Collapsed: a narrow strip that is still a drop target, so cards can
  // be dragged onto a collapsed column.
  if (collapsed) {
    return (
      <div
        id={`board-column-${column.id}`}
        ref={setNodeRef}
        className={cn(
          "flex w-10 shrink-0 flex-col items-center gap-2 rounded-md border border-line bg-surface/60 py-2 transition-colors",
          isOver && "border-accent bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10",
          highlighted && "bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10",
        )}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={`Expand column ${column.name}`}
          aria-expanded={false}
          title={`Expand ${column.name}`}
          className="rounded p-1 text-ink-muted hover:bg-line/50 hover:text-ink"
        >
          <ChevronsLeftRight className="h-3.5 w-3.5" />
        </button>
        <span className="font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">{count}</span>
        <span
          className="max-h-60 truncate font-[family-name:var(--font-plex-mono)] text-[11px] font-semibold tracking-[0.08em] text-ink uppercase [writing-mode:vertical-rl]"
          title={column.name}
        >
          {column.name}
        </span>
      </div>
    );
  }

  return (
    <div
      id={`board-column-${column.id}`}
      className={cn(
        "flex w-[280px] shrink-0 flex-col rounded-md transition-colors duration-500",
        highlighted && "bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10",
      )}
    >
      {/* "Title block" header — the drafting-plate corner tick and
          baseline rule are the board's signature detail, standing in
          for the generic plain-text column label used everywhere else
          in this genre of app. */}
      <div className="mb-3 border-b border-line px-0.5 pb-1.5">
        <div className="flex items-center gap-2">
          <span className="h-3 w-px shrink-0 bg-accent" />
          <span
            className="min-w-0 truncate font-[family-name:var(--font-plex-mono)] text-[11px] font-semibold tracking-[0.08em] text-ink uppercase"
            title={column.name}
          >
            {column.name}
          </span>
          <span className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">{count}</span>
          {column.isBlockedColumn && (
            <span className="shrink-0 rounded bg-[#C1440E]/10 px-1.5 py-0.5 text-[11px] font-medium text-danger dark:bg-[#E8703A]/22">
              blocked
            </span>
          )}
          {column.requiresApproval && (
            <span
              title="Cards need sign-off before they can move here"
              className="shrink-0 rounded bg-[#6554C0]/10 px-1.5 py-0.5 text-[11px] font-medium text-violet dark:bg-[#8777D9]/22"
            >
              sign-off
            </span>
          )}
          {column.category === "CANCELLED" ? (
            <span className="shrink-0 rounded bg-line px-1.5 py-0.5 text-[11px] font-medium text-ink-muted">
              cancelled
            </span>
          ) : column.isDoneColumn ? (
            <span className="shrink-0 rounded bg-[#0F7A5C]/10 px-1.5 py-0.5 text-[11px] font-medium text-success dark:bg-[#3FBF95]/22">
              done
            </span>
          ) : column.category === "IN_REVIEW" ? (
            <span className="shrink-0 rounded bg-[#1D5C8A]/10 px-1.5 py-0.5 text-[11px] font-medium text-accent dark:bg-[#5B9BD5]/22">
              review
            </span>
          ) : null}
          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={`Collapse column ${column.name}`}
              aria-expanded
              title="Collapse column"
              className="ml-auto shrink-0 rounded p-0.5 text-ink-muted hover:bg-line/50 hover:text-ink"
            >
              <ChevronsRightLeft className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={setNodeRef}
        className={cn(
          "thin-scrollbar flex flex-1 flex-col gap-2 overflow-y-auto rounded-md border border-transparent p-1.5 transition-colors sm:max-h-[calc(100dvh-17rem)]",
          isOver && "border-accent bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10",
        )}
      >
        <SortableContext items={orderedCards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {groupBy === "none"
            ? orderedCards.map((card) => (
                <CardPreview
                  key={card.id}
                  card={card}
                  isDoneColumn={column.isDoneColumn}
                  onOpen={onOpenCard}
                  density={density}
                  quickActions={quickActions}
                />
              ))
            : bands.map((band) => {
                const cards = cardsInBand(column.cards, band, groupBy);
                if (cards.length === 0) return null;
                return (
                  <div key={band.key} className="space-y-2">
                    <p className="px-0.5 text-[11px] font-medium tracking-wide text-ink-muted uppercase">
                      {band.label} <span className="normal-case">({cards.length})</span>
                    </p>
                    {cards.map((card) => (
                      <CardPreview
                        key={card.id}
                        card={card}
                        isDoneColumn={column.isDoneColumn}
                        onOpen={onOpenCard}
                        density={density}
                        quickActions={quickActions}
                      />
                    ))}
                  </div>
                );
              })}
        </SortableContext>

        {column.cards.length === 0 && (
          <p className="rounded-md border border-dashed border-line px-2 py-3 text-center text-[12px] text-ink-muted">
            {filtered ? "No cards match the filters" : column.requiresApproval ? "Signed-off cards land here" : "No cards yet"}
          </p>
        )}

        {/* A new card can't have been signed off yet, so a gated column
            has no "+ Add card" (the server rejects it too). */}
        {column.requiresApproval || !canAdd ? null : adding ? (
          <div className="rounded-md border border-line bg-surface p-2">
            <textarea
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape") {
                  setAdding(false);
                  setTitle("");
                }
              }}
              onBlur={submit}
              placeholder="Card title"
              rows={2}
              className="w-full resize-none bg-transparent text-[13px] text-ink outline-none"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[13px] text-ink-muted hover:bg-line/50"
          >
            <Plus className="h-4 w-4" />
            Add card
          </button>
        )}
      </div>
    </div>
  );
}
