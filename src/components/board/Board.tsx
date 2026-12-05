"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Rows3, Rows4, SlidersHorizontal } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { useRealtimeBoard } from "@/hooks/useRealtimeBoard";
import { Column } from "./Column";
import { CardPreview, type CardQuickActionsContext, type Density } from "./CardPreview";
import type { QuickAction } from "./CardQuickActions";
import { BOARD_REFRESH_EVENT } from "./BoardHeader";
import { parseIdList, prefKey, toggleId, usePref } from "@/lib/prefs";
import { BoardProgressBar } from "./BoardProgressBar";
import {
  BoardFilterBar,
  EMPTY_BOARD_FILTERS,
  hasActiveFilters,
  matchesOwner,
  matchesWorkstream,
  type BoardFilters,
} from "./BoardFilterBar";
import { useWorkstreams } from "./useWorkstreams";
import {
  computeBands,
  groupCardsByBand,
  subscribeToGroupBy,
  getStoredGroupBy,
  getStoredGroupByServerSnapshot,
  setStoredGroupBy,
  type GroupBy,
} from "./swimlanes";
import { Select } from "@/components/ui/select";
import { CardDetailPanel } from "@/components/card-detail/CardDetailPanel";
import { addCardToColumn, isTempId, makeTempBoardCard, removeCardFromColumns } from "@/lib/optimistic";
import { useToast } from "@/components/ui/toast";
import type { BoardColumn, CardTypeOption, MemberOption, LabelOption, ContactOption } from "./types";

export function Board({
  boardId,
  organizationId,
  canEdit = true,
  initialColumns,
  cardTypes,
  members,
  labels,
  contacts,
}: {
  boardId: string;
  organizationId: string;
  /// False for viewers: no drag-and-drop, adding or quick actions.
  canEdit?: boolean;
  initialColumns: BoardColumn[];
  cardTypes: CardTypeOption[];
  members: MemberOption[];
  labels: LabelOption[];
  contacts: ContactOption[];
}) {
  const searchParams = useSearchParams();
  const [columns, setColumns] = useState(initialColumns);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [filters, setFilters] = useState<BoardFilters>(EMPTY_BOARD_FILTERS);
  const workstreams = useWorkstreams(boardId);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [highlightedColumnId, setHighlightedColumnId] = useState<string | null>(null);
  // Refused drops (sign-off gate, Epic 16) and failed optimistic saves
  // (Epic 13) explain themselves instead of silently snapping back.
  const toast = useToast();
  const groupBy = useSyncExternalStore(
    subscribeToGroupBy,
    () => getStoredGroupBy(boardId),
    getStoredGroupByServerSnapshot,
  );

  function updateGroupBy(next: GroupBy) {
    setStoredGroupBy(boardId, next);
  }

  // Deep-link support: a notification email (or the search palette) links
  // to /boards/[boardId]?card=[cardId], opening straight to that card. A
  // lazy useState initializer only runs on first mount, which misses
  // client-side navigations that land on this same already-mounted Board
  // instance (e.g. searching from within a board to another card on the
  // same board) — so this reacts to searchParams changing instead, via
  // "adjusting state during render" rather than an effect (a setState
  // called synchronously inside useEffect here would cause an extra,
  // avoidable render pass; this pattern lets React fold it into the same
  // render that noticed the change).
  const [syncedCardParam, setSyncedCardParam] = useState<string | null>(null);
  const cardParam = searchParams.get("card");
  if (cardParam && cardParam !== syncedCardParam) {
    setSyncedCardParam(cardParam);
    setOpenCardId(cardParam);
  }

  const utils = trpc.useUtils();
  const moveCard = trpc.card.move.useMutation({
    onSuccess: (res) => {
      // Roadmap 2.5: allowed, but say so.
      if (res.openBlockers > 0) {
        toast(
          `"${res.title}" is done, but ${res.openBlockers === 1 ? "a task it waits on isn't" : `${res.openBlockers} tasks it waits on aren't`} finished yet.`,
          "error",
        );
      }
    },
  });
  const createCard = trpc.card.create.useMutation();
  const updateCard = trpc.card.update.useMutation();
  const setAssignees = trpc.card.setAssignees.useMutation();
  const setArchived = trpc.card.setArchived.useMutation();
  const { data: me } = trpc.user.me.useQuery();

  // Per-user view preferences (roadmap 1.5): collapsed columns per board,
  // card density per workspace.
  const [collapsedRaw, setCollapsedRaw] = usePref(me ? prefKey(me.id, "board", boardId, "collapsed") : null);
  const collapsed = parseIdList(collapsedRaw);
  const toggleCollapsed = (columnId: string) => setCollapsedRaw(JSON.stringify(toggleId(collapsed, columnId)));
  const [densityRaw, setDensityRaw] = usePref(me ? prefKey(me.id, "org", organizationId, "density") : null);
  const density: Density = densityRaw === "compact" ? "compact" : "comfortable";

  const pointer = useSensor(PointerSensor, { activationConstraint: { distance: 5 } });
  const keyboard = useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates });
  // Viewers can't drag: no sensors at all.
  const sensors = useSensors(...(canEdit ? [pointer, keyboard] : []));

  const activeCard = activeCardId
    ? columns.flatMap((c) => c.cards).find((c) => c.id === activeCardId)
    : undefined;
  const activeCardColumn = activeCardId
    ? columns.find((c) => c.cards.some((card) => card.id === activeCardId))
    : undefined;

  // Bands are derived from every card on the board (not just one
  // column's) so the same band lands in the same position in every
  // column — see swimlanes.ts.
  const bands = computeBands(
    columns.flatMap((c) => c.cards),
    groupBy,
    workstreams,
  );

  // Filtering only narrows what's rendered — `columns` itself (the real
  // source of truth for drag-and-drop and position math) is untouched,
  // so clearing the filters mid-session always restores the exact
  // original board with no risk of corrupted card positions.
  const filteredColumns = hasActiveFilters(filters)
    ? columns.map((col) => ({
        ...col,
        cards: col.cards.filter((card) => {
          if (filters.assigneeId && !card.assignees.some((a) => a.user?.id === filters.assigneeId)) return false;
          if (!matchesOwner(card, filters.ownerId)) return false;
          if (filters.cardTypeId && card.cardType?.id !== filters.cardTypeId) return false;
          if (!matchesWorkstream(card, filters.workstreamId)) return false;
          if (filters.priority && card.priority !== filters.priority) return false;
          if (filters.labelId && !card.labels.some(({ label }) => label.id === filters.labelId)) return false;
          if (filters.blockedOnly && !card.isBlocked) return false;
          return true;
        }),
      }))
    : columns;

  // Optimistic moves/creates (Epic 13) update `columns` locally before
  // the server answers. A refresh landing mid-flight — the realtime echo
  // of our own first move, say, while a second move is still pending —
  // would snap cards back to server state and then forward again. So
  // while any board mutation is pending, refreshes are skipped, and the
  // last mutation to settle runs one refresh to reconcile everything.
  const pendingMutations = useRef(0);

  function beginMutation() {
    pendingMutations.current += 1;
  }

  function endMutation() {
    pendingMutations.current -= 1;
    if (pendingMutations.current === 0) {
      void refreshBoard();
    }
  }

  async function refreshBoard() {
    if (pendingMutations.current > 0) return;
    // Refetches both columns and cards (not just cards) so a column
    // added/renamed/reordered/deleted by another session — not just a
    // card change — is reflected too; both tables feed this same view
    // and both are realtime-subscribed below.
    const [board, cards] = await Promise.all([
      utils.board.byId.fetch({ boardId }),
      utils.card.listByBoard.fetch({ boardId }),
    ]);
    // A mutation may have started while this fetch was in flight; its
    // settle will refresh again, so don't clobber its optimistic state.
    if (pendingMutations.current > 0) return;
    setColumns(
      board.columns.map((col) => ({
        ...col,
        cards: cards.filter((c) => c.columnId === col.id),
      })),
    );
  }

  useRealtimeBoard(boardId, refreshBoard);

  // "New task" in the board header creates the card outside this
  // component; refresh as soon as it exists rather than waiting for the
  // realtime echo. Ref kept current in an effect (same as useRealtimeBoard).
  const refreshRef = useRef(refreshBoard);
  useEffect(() => {
    refreshRef.current = refreshBoard;
  });
  useEffect(() => {
    const onRefresh = () => void refreshRef.current();
    window.addEventListener(BOARD_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(BOARD_REFRESH_EVENT, onRefresh);
  }, []);

  function handleDragStart(event: DragStartEvent) {
    setActiveCardId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCardId(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;
    // A just-created card has no server ID yet; let card.create settle.
    if (isTempId(activeId)) return;

    const sourceColumn = columns.find((col) => col.cards.some((c) => c.id === activeId));
    const targetColumn =
      columns.find((col) => col.id === overId) ??
      columns.find((col) => col.cards.some((c) => c.id === overId));
    if (!sourceColumn || !targetColumn) return;

    const card = sourceColumn.cards.find((c) => c.id === activeId);
    if (!card) return;

    if (targetColumn.id !== sourceColumn.id && targetColumn.requiresApproval && !card.approvedAt) {
      toast(
        card.approverId
          ? `"${card.title}" needs sign-off before it can go into ${targetColumn.name}.`
          : `"${card.title}" needs an approver and their sign-off before it can go into ${targetColumn.name}.`,
        "error",
      );
      return;
    }

    // Neighbor lookup uses the same band-grouped order the column is
    // actually rendered in (identity when groupBy is "none") — otherwise
    // a drag between two swimlane bands would compute a fractional
    // index against neighbors that aren't the ones visually adjacent to
    // the drop.
    const targetCardsOrdered = groupCardsByBand(targetColumn.cards, bands, groupBy);
    const targetCardsWithoutActive = targetCardsOrdered.filter((c) => c.id !== activeId);
    const overIndex = targetCardsOrdered.findIndex((c) => c.id === overId);
    const insertIndex =
      overIndex === -1 ? targetCardsWithoutActive.length : Math.min(overIndex, targetCardsWithoutActive.length);

    const before = targetCardsWithoutActive[insertIndex - 1]?.position ?? null;
    const after = targetCardsWithoutActive[insertIndex]?.position ?? null;

    const snapshot = columns;
    setColumns((prev) =>
      prev.map((col) => {
        if (col.id === sourceColumn.id && col.id === targetColumn.id) {
          const newCards = [...targetCardsWithoutActive];
          newCards.splice(insertIndex, 0, card);
          return { ...col, cards: newCards };
        }
        if (col.id === sourceColumn.id) {
          return { ...col, cards: col.cards.filter((c) => c.id !== activeId) };
        }
        if (col.id === targetColumn.id) {
          const newCards = [...targetCardsWithoutActive];
          newCards.splice(insertIndex, 0, card);
          return { ...col, cards: newCards };
        }
        return col;
      }),
    );

    // Rolls back to the board as it was just before this drag — not to
    // initialColumns (the server render), which would also undo every
    // other change made since the page loaded.
    beginMutation();
    moveCard.mutate(
      { cardId: activeId, columnId: targetColumn.id, beforePosition: before, afterPosition: after },
      {
        onError: (err) => {
          setColumns(snapshot);
          // PRECONDITION_FAILED: e.g. the approval was revoked in another
          // session since this board last refreshed.
          toast(
            err.data?.code === "PRECONDITION_FAILED" ? err.message : "Couldn't move the card — it's back where it was.",
            "error",
          );
        },
        onSettled: endMutation,
      },
    );
  }

  function handleAddCard(columnId: string, title: string) {
    const column = columns.find((c) => c.id === columnId);
    if (!column) return;
    const tempCard = makeTempBoardCard(column, title);
    setColumns((prev) => addCardToColumn(prev, columnId, tempCard));

    // The settle refresh swaps the placeholder for the real card.
    beginMutation();
    createCard.mutate(
      { boardId, columnId, title },
      {
        onError: () => {
          setColumns((prev) => removeCardFromColumns(prev, tempCard.id));
          toast(`Couldn't add "${title}". Try again.`, "error");
        },
        onSettled: endMutation,
      },
    );
  }

  // Card "⋯" menu (roadmap 1.6). Same optimistic pattern as drag-and-drop:
  // update locally, roll back with an explanation if the server refuses.
  function handleQuickAction(cardId: string, action: QuickAction) {
    if (isTempId(cardId)) return;
    const sourceColumn = columns.find((col) => col.cards.some((c) => c.id === cardId));
    const card = sourceColumn?.cards.find((c) => c.id === cardId);
    if (!sourceColumn || !card) return;
    const snapshot = columns;
    const fail = (err: { message: string; data?: { code?: string } | null }, fallback: string) => {
      setColumns(snapshot);
      const code = err.data?.code;
      toast(code === "PRECONDITION_FAILED" || code === "FORBIDDEN" || code === "BAD_REQUEST" ? err.message : fallback, "error");
    };

    switch (action.kind) {
      case "priority": {
        setColumns((prev) =>
          prev.map((col) => ({
            ...col,
            cards: col.cards.map((c) => (c.id === cardId ? { ...c, priority: action.priority } : c)),
          })),
        );
        beginMutation();
        updateCard.mutate(
          { cardId, priority: action.priority },
          { onError: (err) => fail(err, "Couldn't change the priority."), onSettled: endMutation },
        );
        return;
      }
      case "assign-me": {
        if (!me) return;
        const others = card.assignees
          .filter((a) => a.user?.id !== me.id)
          .map((a) => (a.user ? { userId: a.user.id } : { contactId: a.contact!.id }));
        const next = action.assign ? [...others, { userId: me.id }] : others;
        beginMutation();
        setAssignees.mutate(
          { cardId, assignees: next },
          { onError: (err) => fail(err, "Couldn't update the assignees."), onSettled: endMutation },
        );
        return;
      }
      case "move": {
        const target = columns.find((c) => c.id === action.columnId);
        if (!target || target.id === sourceColumn.id) return;
        if (target.requiresApproval && !card.approvedAt) {
          toast(`"${card.title}" needs sign-off before it can go into ${target.name}.`, "error");
          return;
        }
        // Appended at the bottom of the target column.
        const ordered = groupCardsByBand(target.cards, bands, groupBy);
        const before = ordered[ordered.length - 1]?.position ?? null;
        setColumns((prev) =>
          prev.map((col) => {
            if (col.id === sourceColumn.id) return { ...col, cards: col.cards.filter((c) => c.id !== cardId) };
            if (col.id === target.id) return { ...col, cards: [...col.cards, { ...card, columnId: target.id }] };
            return col;
          }),
        );
        beginMutation();
        moveCard.mutate(
          { cardId, columnId: target.id, beforePosition: before, afterPosition: null },
          { onError: (err) => fail(err, "Couldn't move the card — it's back where it was."), onSettled: endMutation },
        );
        return;
      }
      case "archive": {
        setColumns((prev) => removeCardFromColumns(prev, cardId));
        beginMutation();
        setArchived.mutate(
          { cardId, archived: true },
          {
            onSuccess: () => toast(`Archived "${card.title}". Restore it from board settings → Archived cards.`, "success"),
            onError: (err) => fail(err, "Couldn't archive the card."),
            onSettled: endMutation,
          },
        );
        return;
      }
    }
  }

  const quickActions: CardQuickActionsContext = {
    meId: me?.id ?? null,
    columns: columns.map((c) => ({
      id: c.id,
      name: c.name,
      blockedReason: c.requiresApproval ? "Needs sign-off: move it here after the approver signs off" : undefined,
    })),
    onAction: handleQuickAction,
  };

  function openCard(cardId: string) {
    if (!isTempId(cardId)) setOpenCardId(cardId);
  }

  // Cards already visually group by column, and "filter by column" isn't
  // a concept BoardFilters has — so a progress-bar segment click scrolls
  // to and briefly highlights that column instead of filtering to it.
  function handleProgressSegmentClick(columnId: string) {
    document.getElementById(`board-column-${columnId}`)?.scrollIntoView({ behavior: "smooth", inline: "center" });
    setHighlightedColumnId(columnId);
    setTimeout(() => setHighlightedColumnId((current) => (current === columnId ? null : current)), 1200);
  }

  // Named for screen readers using a card's title and column name instead
  // of dnd-kit's default "draggable item" wording — the only part of
  // keyboard drag-and-drop a sighted mouse user never has to think about.
  function findCard(id: string) {
    return columns.flatMap((c) => c.cards).find((c) => c.id === id);
  }
  function findColumnFor(id: string) {
    return columns.find((c) => c.id === id) ?? columns.find((c) => c.cards.some((card) => card.id === id));
  }

  const announcements: Announcements = {
    onDragStart({ active }) {
      const card = findCard(String(active.id));
      return card ? `Picked up "${card.title}".` : undefined;
    },
    onDragOver({ active, over }) {
      if (!over) return undefined;
      const card = findCard(String(active.id));
      const column = findColumnFor(String(over.id));
      return card && column ? `"${card.title}" is over the ${column.name} column.` : undefined;
    },
    onDragEnd({ active, over }) {
      const card = findCard(String(active.id));
      if (!card) return undefined;
      if (!over) return `Moving "${card.title}" was cancelled.`;
      const column = findColumnFor(String(over.id));
      return column ? `"${card.title}" was moved to the ${column.name} column.` : undefined;
    },
    onDragCancel({ active }) {
      const card = findCard(String(active.id));
      return card ? `Moving "${card.title}" was cancelled.` : undefined;
    },
  };

  return (
    <>
      {/* Desktop/tablet: filters + group-by inline, same as always. */}
      <div className="mb-3 hidden flex-wrap items-start justify-between gap-2 sm:flex">
        <BoardFilterBar filters={filters} onChange={setFilters} members={members} cardTypes={cardTypes} labels={labels} workstreams={workstreams} />
        <div className="flex shrink-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setDensityRaw(density === "compact" ? null : "compact")}
          aria-pressed={density === "compact"}
          title="Show cards in a denser layout"
          className={cn(
            "flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm hover:bg-subtle",
            density === "compact" ? "border-accent/50 bg-subtle text-ink" : "border-line text-ink-muted hover:text-ink",
          )}
        >
          {density === "compact" ? <Rows4 className="h-4 w-4" /> : <Rows3 className="h-4 w-4" />}
          Compact
        </button>
        <label className="flex shrink-0 items-center gap-1.5 text-sm text-ink-muted">
          Group by
          <Select
            value={groupBy}
            onChange={(e) => updateGroupBy(e.target.value as GroupBy)}
            className="w-auto"
          >
            <option value="none">None</option>
            <option value="owner">Owner</option>
            <option value="assignee">Assignee</option>
            <option value="priority">Priority</option>
            <option value="type">Type</option>
            {workstreams.length > 0 && <option value="workstream">Workstream</option>}
          </Select>
        </label>
        </div>
      </div>

      {/* Mobile: filters/group-by collapse behind one button instead of
          eating ~40% of a phone screen's vertical space before any card
          is visible (found during a live UX audit — see Epic 8). */}
      <div className="mb-3 sm:hidden">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-medium text-ink"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Filters
          {(hasActiveFilters(filters) || groupBy !== "none") && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          )}
        </button>
      </div>

      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 sm:hidden">
          <div className="absolute inset-0 bg-black/20" onClick={() => setMobileFiltersOpen(false)} />
          <div className="absolute right-0 bottom-0 left-0 max-h-[80vh] overflow-y-auto rounded-t-xl border-t border-line bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Filters</h2>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="text-sm font-medium text-accent"
              >
                Done
              </button>
            </div>
            <div className="flex flex-col items-start gap-3">
              <BoardFilterBar filters={filters} onChange={setFilters} members={members} cardTypes={cardTypes} labels={labels} workstreams={workstreams} />
              <label className="flex w-full items-center justify-between gap-1.5 border-t border-line pt-3 text-sm text-ink">
                Compact cards
                <input
                  type="checkbox"
                  checked={density === "compact"}
                  onChange={(e) => setDensityRaw(e.target.checked ? "compact" : null)}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
              </label>
              <label className="flex w-full items-center justify-between gap-1.5 border-t border-line pt-3 text-sm text-ink">
                Group by
                <Select
                  value={groupBy}
                  onChange={(e) => updateGroupBy(e.target.value as GroupBy)}
                  className="w-auto"
                >
                  <option value="none">None</option>
                  <option value="owner">Owner</option>
                  <option value="assignee">Assignee</option>
                  <option value="priority">Priority</option>
                  <option value="type">Type</option>
            {workstreams.length > 0 && <option value="workstream">Workstream</option>}
                </Select>
              </label>
            </div>
          </div>
        </div>
      )}

      <BoardProgressBar columns={filteredColumns} onSegmentClick={handleProgressSegmentClick} />

      <DndContext
        id={`board-${boardId}`}
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{ announcements }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="blueprint-grid thin-scrollbar flex flex-1 gap-4 overflow-x-auto rounded-lg pb-4">
          {filteredColumns.map((column) => (
            <Column
              key={column.id}
              column={column}
              groupBy={groupBy}
              bands={bands}
              onOpenCard={openCard}
              onAddCard={handleAddCard}
              highlighted={highlightedColumnId === column.id}
              collapsed={collapsed.includes(column.id)}
              onToggleCollapse={me ? () => toggleCollapsed(column.id) : undefined}
              density={density}
              quickActions={canEdit ? quickActions : undefined}
              canAdd={canEdit}
              filtered={hasActiveFilters(filters)}
            />
          ))}
        </div>

        <DragOverlay>
          {activeCard ? (
            // Lifted look while dragging: tilt + deeper shadow.
            <div className="rotate-[1.5deg] rounded-md shadow-xl ring-1 ring-accent/30">
              <CardPreview
                card={activeCard}
                isDoneColumn={activeCardColumn?.isDoneColumn ?? false}
                onOpen={() => {}}
                density={density}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {openCardId && (
        <CardDetailPanel
          cardId={openCardId}
          cardTypes={cardTypes}
          members={members}
          labels={labels}
          contacts={contacts}
          onClose={() => setOpenCardId(null)}
          onChanged={refreshBoard}
          onOpenCard={setOpenCardId}
          canEdit={canEdit}
        />
      )}
    </>
  );
}
