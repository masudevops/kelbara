"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Ban, ChevronDown, ChevronRight, Columns3, Download, Search, Upload, X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { useRealtimeBoard } from "@/hooks/useRealtimeBoard";
import { CardDetailPanel } from "@/components/card-detail/CardDetailPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { downloadCsv, toCsv } from "@/lib/csv";
import { prefKey, usePref } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { assigneeName, collaborators } from "./assignees";
import { backlogFileName, buildBacklogRows } from "./backlogCsv";
import { CsvImportDialog } from "./CsvImportDialog";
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
  BUILTIN_COLUMNS,
  FIXED_COLUMNS,
  clampWidth,
  customFieldColumns,
  groupCards,
  matchesText,
  parseListPrefs,
  sortCards,
  visibleColumns,
  type ListColumn,
  type ListContext,
  type ListGroupBy,
  type ListPrefs,
} from "./listTable";
import { PRIORITY_META, openBlockers, type BoardCard, type CardTypeOption, type ContactOption, type LabelOption, type MemberOption } from "./types";

type Status = { id: string; name: string; requiresApproval: boolean };
type MutationError = { message: string; data?: { code?: string } | null };

const SELECT_COL_WIDTH = 40;
// Inline editors: borderless until hovered/focused, so the table reads as
// a table and still shows what's editable.
const CELL_CONTROL =
  "w-full min-w-0 truncate rounded border border-transparent bg-transparent px-1.5 py-1 text-sm text-ink hover:border-line focus:border-accent focus:outline-none disabled:hover:border-transparent dark:[color-scheme:dark]";

const isoDay = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");

/// List/Table view (roadmap 2.5): every task on the board as a sortable,
/// filterable, groupable table with inline editing and bulk actions. It
/// reads and writes through the same card endpoints as the Kanban board,
/// so changes show up there (and in other open tabs, via realtime) at once.
export function ListView({
  boardId,
  boardName,
  statuses,
  cardTypes,
  members,
  labels,
  contacts,
  canEdit,
}: {
  boardId: string;
  boardName: string;
  statuses: Status[];
  cardTypes: CardTypeOption[];
  members: MemberOption[];
  labels: LabelOption[];
  contacts: ContactOption[];
  canEdit: boolean;
}) {
  const utils = trpc.useUtils();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: me } = trpc.user.me.useQuery();
  const { data: cards } = trpc.card.listByBoard.useQuery({ boardId });
  const { data: custom } = trpc.customField.listValuesByBoard.useQuery({ boardId });
  const refresh = () => {
    void utils.card.listByBoard.invalidate({ boardId });
    void utils.customField.listValuesByBoard.invalidate({ boardId });
  };
  useRealtimeBoard(boardId, refresh);

  // Saved per person and board (roadmap 2.5): columns, widths, sort, grouping.
  const [rawPrefs, setRawPrefs] = usePref(me ? prefKey(me.id, "board", boardId, "list") : null);
  const prefs = useMemo(() => parseListPrefs(rawPrefs), [rawPrefs]);
  const savePrefs = (patch: Partial<ListPrefs>) => setRawPrefs(JSON.stringify({ ...prefs, ...patch }));

  const [filters, setFilters] = useState<BoardFilters>(EMPTY_BOARD_FILTERS);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  // Stable, so the menu takes focus once when it opens, not on every render.
  const focusOnMount = useCallback((el: HTMLElement | null) => el?.focus(), []);
  const [editingTitle, setEditingTitle] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const workstreams = useWorkstreams(boardId);
  // The Workstream column only exists on boards that use workstreams.
  const usesWorkstreams = workstreams.length > 0 || (cards ?? []).some((c) => c.workstream);
  const allColumns = useMemo(
    () => [
      ...BUILTIN_COLUMNS.filter((c) => c.id !== "workstream" || usesWorkstreams),
      ...customFieldColumns(custom?.definitions ?? [], cardTypes),
    ],
    [custom?.definitions, cardTypes, usesWorkstreams],
  );
  const columns = visibleColumns(allColumns, prefs);
  const ctx: ListContext = useMemo(
    () => ({
      statuses: new Map(statuses.map((s, i) => [s.id, { name: s.name, order: i }])),
      fieldValues: custom?.values ?? {},
      workstreamOrder: new Map(workstreams.map((w, i) => [w.id, i])),
    }),
    [statuses, custom?.values, workstreams],
  );

  const visibleCards = useMemo(() => {
    const filtered = (cards ?? []).filter(
      (card) =>
        matchesText(card, query) &&
        (!filters.assigneeId || card.assignees.some((a) => a.user?.id === filters.assigneeId)) &&
        matchesOwner(card, filters.ownerId) &&
        (!filters.cardTypeId || card.cardType?.id === filters.cardTypeId) &&
        matchesWorkstream(card, filters.workstreamId) &&
        (!filters.priority || card.priority === filters.priority) &&
        (!filters.labelId || card.labels.some(({ label }) => label.id === filters.labelId)) &&
        (!filters.blockedOnly || card.isBlocked),
    );
    return sortCards(filtered, prefs.sort, ctx);
  }, [cards, query, filters, prefs.sort, ctx]);
  const groups = groupCards(visibleCards, prefs.groupBy, ctx);
  const selectedVisible = visibleCards.filter((c) => selected.has(c.id));

  // ── Mutations (existing card endpoints; optimistic in the list cache) ──
  const patchCard = (cardId: string, patch: (c: BoardCard) => BoardCard) =>
    utils.card.listByBoard.setData({ boardId }, (prev) =>
      prev?.map((c) => (c.id === cardId ? (patch(c as BoardCard) as typeof c) : c)),
    );
  const onFail = (err: MutationError, fallback: string) => {
    const code = err.data?.code;
    toast(code === "PRECONDITION_FAILED" || code === "FORBIDDEN" || code === "BAD_REQUEST" ? err.message : fallback, "error");
    refresh();
  };
  const update = trpc.card.update.useMutation({ onError: (e) => onFail(e, "Couldn't save that change."), onSettled: refresh });
  const move = trpc.card.move.useMutation({
    onSuccess: (res) => {
      // Roadmap 2.5: allowed, but say so.
      if (res.openBlockers > 0) {
        toast(
          `"${res.title}" is done, but ${res.openBlockers === 1 ? "a task it waits on isn't" : `${res.openBlockers} tasks it waits on aren't`} finished yet.`,
          "error",
        );
      }
    },
    onError: (e) => onFail(e, "Couldn't change the status."),
    onSettled: refresh,
  });
  const setOwner = trpc.card.setOwner.useMutation({ onError: (e) => onFail(e, "Couldn't change the owner."), onSettled: refresh });
  const toggleBlocked = trpc.card.toggleBlocked.useMutation({ onError: (e) => onFail(e, "Couldn't update blocked."), onSettled: refresh });
  const archive = trpc.card.setArchived.useMutation({ onError: (e) => onFail(e, "Couldn't archive that task."), onSettled: refresh });

  function changeStatus(card: BoardCard, columnId: string) {
    if (columnId === card.columnId) return;
    const status = statuses.find((s) => s.id === columnId);
    if (status?.requiresApproval && !card.approvedAt) {
      toast(`"${card.title}" needs sign-off before it can go into ${status.name}.`, "error");
      return;
    }
    // Appended at the bottom of the new column, like the board's "Move to".
    const last = (cards ?? [])
      .filter((c) => c.columnId === columnId && c.id !== card.id)
      .map((c) => c.position)
      .sort()
      .at(-1);
    patchCard(card.id, (c) => ({ ...c, columnId }));
    return move.mutateAsync({ cardId: card.id, columnId, beforePosition: last ?? null, afterPosition: null });
  }
  function changePriority(card: BoardCard, priority: BoardCard["priority"]) {
    patchCard(card.id, (c) => ({ ...c, priority }));
    return update.mutateAsync({ cardId: card.id, priority });
  }
  function changeOwner(card: BoardCard, ownerId: string | null) {
    const m = members.find((x) => x.userId === ownerId);
    patchCard(card.id, (c) => ({ ...c, owner: m ? { id: m.userId, fullName: m.fullName, email: m.email } : null }));
    return setOwner.mutateAsync({ cardId: card.id, ownerId });
  }

  // Bulk actions run one task at a time through the same endpoints, so every
  // rule (sign-off gates, board access) applies to each task; failures are
  // counted, not silently skipped.
  async function bulk(label: string, run: (card: BoardCard) => Promise<unknown> | undefined) {
    let failed = 0;
    for (const card of selectedVisible) {
      try {
        await run(card);
      } catch {
        failed++;
      }
    }
    const done = selectedVisible.length - failed;
    toast(
      failed ? `${label}: ${done} updated, ${failed} couldn't be.` : `${label}: ${done} task${done === 1 ? "" : "s"} updated.`,
      failed ? "error" : "success",
    );
    refresh();
  }

  // Exports the selected tasks, or everything shown (filters + sort), in the
  // same format the importer reads back.
  function exportCsv() {
    const rows = buildBacklogRows({
      cards: selectedVisible.length ? selectedVisible : visibleCards,
      columnNames: Object.fromEntries(statuses.map((s) => [s.id, s.name])),
      cardTypes,
      fields: custom?.definitions ?? [],
      fieldValues: custom?.values ?? {},
    });
    downloadCsv(backlogFileName(boardName), toCsv(rows));
  }

  // ── Column resizing ──
  const resizing = useRef<{ id: string; startX: number; startW: number } | null>(null);
  const [liveWidths, setLiveWidths] = useState<Record<string, number>>({});
  const widthOf = (c: ListColumn) => liveWidths[c.id] ?? c.width;
  function startResize(e: React.PointerEvent, column: ListColumn) {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    resizing.current = { id: column.id, startX: e.clientX, startW: widthOf(column) };
  }
  function onResizeMove(e: React.PointerEvent) {
    const r = resizing.current;
    if (!r) return;
    setLiveWidths((w) => ({ ...w, [r.id]: clampWidth(r.startW + e.clientX - r.startX) }));
  }
  function endResize() {
    const r = resizing.current;
    if (!r) return;
    resizing.current = null;
    const width = liveWidths[r.id];
    if (width) savePrefs({ widths: { ...prefs.widths, [r.id]: width } });
    setLiveWidths({});
  }
  function resizeByKeyboard(e: React.KeyboardEvent, column: ListColumn) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const width = clampWidth(widthOf(column) + (e.key === "ArrowRight" ? 16 : -16));
    savePrefs({ widths: { ...prefs.widths, [column.id]: width } });
  }

  function toggleSort(column: ListColumn) {
    if (!column.sortable) return;
    const current = prefs.sort?.key === column.id ? prefs.sort.dir : null;
    savePrefs({ sort: current === null ? { key: column.id, dir: "asc" } : current === "asc" ? { key: column.id, dir: "desc" } : null });
  }

  // Pinned left: selection, ID and Title stay in view while scrolling.
  const stickyLeft = new Map<string, number>();
  {
    let left = SELECT_COL_WIDTH;
    for (const c of columns) {
      if (!FIXED_COLUMNS.includes(c.id)) break;
      stickyLeft.set(c.id, left);
      left += widthOf(c);
    }
  }
  const tableWidth = SELECT_COL_WIDTH + columns.reduce((sum, c) => sum + widthOf(c), 0);

  function cell(card: BoardCard, column: ListColumn): ReactNode {
    const disabled = !canEdit;
    switch (column.id) {
      case "key":
        return (
          <button
            type="button"
            onClick={() => setOpenCardId(card.id)}
            className="font-[family-name:var(--font-plex-mono)] text-[12px] text-ink-muted hover:text-accent hover:underline"
          >
            {card.key}
          </button>
        );
      case "title":
        return editingTitle === card.id ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
              setEditingTitle(null);
              if (title && title !== card.title) {
                patchCard(card.id, (c) => ({ ...c, title }));
                update.mutate({ cardId: card.id, title });
              }
            }}
          >
            <input
              name="title"
              defaultValue={card.title}
              autoFocus
              maxLength={200}
              aria-label={`Title of ${card.key}`}
              onBlur={(e) => e.currentTarget.form?.requestSubmit()}
              onKeyDown={(e) => e.key === "Escape" && setEditingTitle(null)}
              className={cn(CELL_CONTROL, "border-accent")}
            />
          </form>
        ) : (
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setOpenCardId(card.id)}
              className="min-w-0 truncate text-left text-sm font-medium text-ink hover:text-accent"
              title={card.title}
            >
              {card.title}
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditingTitle(card.id)}
                className="shrink-0 rounded px-1 text-[11px] text-ink-muted opacity-0 group-hover:opacity-100 hover:text-ink focus:opacity-100"
                aria-label={`Rename ${card.key}`}
              >
                Rename
              </button>
            )}
          </div>
        );
      case "status":
        return (
          <select
            className={CELL_CONTROL}
            value={card.columnId}
            disabled={disabled}
            aria-label={`Status of ${card.key}`}
            onChange={(e) => void changeStatus(card, e.target.value)?.catch(() => {})}
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        );
      case "type":
        return (
          <select
            className={CELL_CONTROL}
            value={card.cardType?.id ?? ""}
            disabled={disabled}
            aria-label={`Type of ${card.key}`}
            onChange={(e) => {
              const type = cardTypes.find((t) => t.id === e.target.value) ?? null;
              patchCard(card.id, (c) => ({ ...c, cardType: type }));
              update.mutate({ cardId: card.id, cardTypeId: type?.id ?? null });
            }}
          >
            <option value="">No type</option>
            {cardTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        );
      case "workstream":
        return (
          <select
            className={CELL_CONTROL}
            value={card.workstream?.id ?? ""}
            disabled={disabled}
            aria-label={`Workstream of ${card.key}`}
            onChange={(e) => {
              const workstream = workstreams.find((w) => w.id === e.target.value) ?? null;
              patchCard(card.id, (c) => ({ ...c, workstream }));
              update.mutate({ cardId: card.id, workstreamId: workstream?.id ?? null });
            }}
          >
            <option value="">No workstream</option>
            {workstreams.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        );
      case "priority":
        return (
          <select
            className={CELL_CONTROL}
            style={{ color: PRIORITY_META[card.priority].text }}
            value={card.priority}
            disabled={disabled}
            aria-label={`Priority of ${card.key}`}
            onChange={(e) => void changePriority(card, e.target.value as BoardCard["priority"]).catch(() => {})}
          >
            {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_META[p].label}
              </option>
            ))}
          </select>
        );
      case "owner":
        return (
          <select
            className={CELL_CONTROL}
            value={card.owner?.id ?? ""}
            disabled={disabled}
            aria-label={`Owner of ${card.key}`}
            onChange={(e) => void changeOwner(card, e.target.value || null).catch(() => {})}
          >
            <option value="">No owner</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName ?? m.email}
              </option>
            ))}
          </select>
        );
      case "collaborators": {
        const names = collaborators(card).map(assigneeName);
        return (
          <span className="block truncate text-sm text-ink-muted" title={names.join(", ")}>
            {names.join(", ")}
          </span>
        );
      }
      case "startDate":
      case "dueDate": {
        const field = column.id;
        return (
          <input
            type="date"
            className={CELL_CONTROL}
            value={isoDay(card[field])}
            disabled={disabled}
            aria-label={`${column.label} date of ${card.key}`}
            onChange={(e) => {
              const value = e.target.value ? `${e.target.value}T00:00:00.000Z` : null;
              patchCard(card.id, (c) => ({ ...c, [field]: value ? new Date(value) : null }));
              update.mutate({ cardId: card.id, [field]: value });
            }}
          />
        );
      }
      case "labels":
        return (
          <span className="flex min-w-0 gap-1 overflow-hidden" title={card.labels.map((l) => l.label.name).join(", ")}>
            {card.labels.map(({ label }) => (
              <Badge key={label.id} color={label.color} className="shrink-0">
                {label.name}
              </Badge>
            ))}
          </span>
        );
      case "blocked":
        return (
          <label className="flex items-center gap-1.5 text-sm">
            <Checkbox
              checked={card.isBlocked}
              disabled={disabled}
              aria-label={`${card.key} blocked`}
              onChange={(e) => {
                const isBlocked = e.target.checked;
                patchCard(card.id, (c) => ({ ...c, isBlocked }));
                toggleBlocked.mutate({ cardId: card.id, isBlocked });
              }}
            />
            {card.isBlocked && <Ban className="h-3.5 w-3.5 text-danger" aria-hidden />}
          </label>
        );
      case "waitingOn": {
        const open = openBlockers(card);
        return (
          <span className="block truncate text-sm text-ink-muted" title={open.map((b) => `${b.key} ${b.title}`).join(", ")}>
            {open.map((b) => b.key).join(", ")}
          </span>
        );
      }
      case "checklist": {
        const total = card.checklistItems.length;
        if (total === 0) return <span className="text-sm text-ink-muted">—</span>;
        const done = card.checklistItems.filter((i) => i.isDone).length;
        return (
          <span className="text-sm tabular-nums text-ink-muted" aria-label={`${done} of ${total} checklist items done`}>
            {done}/{total}
          </span>
        );
      }
      default: {
        const value = custom?.values[card.id]?.[column.id.slice(3)];
        return <span className="block truncate text-sm text-ink" title={value ?? ""}>{value ?? ""}</span>;
      }
    }
  }

  if (!cards) {
    return <p className="py-10 text-sm text-ink-muted">Loading tasks…</p>;
  }

  const allSelected = visibleCards.length > 0 && selectedVisible.length === visibleCards.length;

  return (
    <div>
      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find by ID, title, person, label"
            aria-label="Find tasks"
            className="w-64 pl-8"
          />
        </div>
        <BoardFilterBar filters={filters} onChange={setFilters} members={members} cardTypes={cardTypes} labels={labels} workstreams={workstreams} />
        {hasActiveFilters(filters) && (
          <button type="button" onClick={() => setFilters(EMPTY_BOARD_FILTERS)} className="text-sm text-accent hover:underline">
            Clear filters
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-sm text-ink-muted">
            Group by
            <Select
              value={prefs.groupBy}
              onChange={(e) => savePrefs({ groupBy: e.target.value as ListGroupBy })}
              className="w-auto"
            >
              <option value="none">None</option>
              <option value="status">Status</option>
              <option value="owner">Owner</option>
              <option value="priority">Priority</option>
              <option value="type">Type</option>
              {usesWorkstreams && <option value="workstream">Workstream</option>}
            </Select>
          </label>
          <Button
            type="button"
            variant="secondary"
            onClick={exportCsv}
            title={selectedVisible.length ? "Export the selected tasks" : "Export the tasks shown"}
          >
            <Download className="h-4 w-4" />
            Export{selectedVisible.length ? ` (${selectedVisible.length})` : ""}
          </Button>
          {canEdit && (
            <Button type="button" variant="secondary" onClick={() => setImporting(true)}>
              <Upload className="h-4 w-4" />
              Import
            </Button>
          )}
          <div className="relative">
            <Button
              type="button"
              variant="secondary"
              id="list-columns-toggle"
              onClick={() => setColumnsOpen((v) => !v)}
              aria-expanded={columnsOpen}
              aria-controls="list-columns-menu"
            >
              <Columns3 className="h-4 w-4" />
              Columns
            </Button>
            {columnsOpen && (
              <div
                id="list-columns-menu"
                ref={focusOnMount}
                tabIndex={-1}
                onKeyDown={(e) => e.key === "Escape" && setColumnsOpen(false)}
                onBlur={(e) => {
                  const next = e.relatedTarget as HTMLElement | null;
                  if (!e.currentTarget.contains(next) && next?.id !== "list-columns-toggle") setColumnsOpen(false);
                }}
                className="absolute right-0 z-30 mt-1 max-h-96 w-64 overflow-y-auto rounded-md border border-line bg-surface p-2 shadow-lg focus:outline-none"
              >
                <p className="px-1 pb-1 text-xs text-ink-muted">Show columns</p>
                {allColumns.map((c) => {
                  const fixed = FIXED_COLUMNS.includes(c.id);
                  const on = columns.some((v) => v.id === c.id);
                  return (
                    <label key={c.id} className="flex items-center gap-2 rounded px-1 py-1 text-sm text-ink hover:bg-subtle">
                      <Checkbox
                        checked={on}
                        disabled={fixed}
                        onChange={() => {
                          const ids = columns.map((v) => v.id);
                          savePrefs({ visible: on ? ids.filter((id) => id !== c.id) : [...ids, c.id] });
                        }}
                      />
                      {c.label}
                      {c.id.startsWith("cf:") && <span className="ml-auto text-[11px] text-ink-muted">field</span>}
                    </label>
                  );
                })}
                <button
                  type="button"
                  onClick={() => savePrefs({ visible: null, widths: {} })}
                  className="mt-1 w-full rounded px-1 py-1 text-left text-sm text-accent hover:bg-subtle"
                >
                  Reset columns
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bulk actions */}
      {canEdit && selectedVisible.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="sticky top-0 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-md border border-accent/40 bg-subtle px-3 py-2"
        >
          <span className="text-sm font-medium text-ink">{selectedVisible.length} selected</span>
          <Select
            aria-label="Set status for selected"
            value=""
            className="w-auto"
            onChange={(e) => {
              const id = e.target.value;
              if (id) void bulk("Status", (card) => changeStatus(card, id));
            }}
          >
            <option value="">Status…</option>
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Set priority for selected"
            value=""
            className="w-auto"
            onChange={(e) => {
              const p = e.target.value as BoardCard["priority"];
              if (p) void bulk("Priority", (card) => (card.priority === p ? undefined : changePriority(card, p)));
            }}
          >
            <option value="">Priority…</option>
            {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
              <option key={p} value={p}>
                {PRIORITY_META[p].label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Set owner for selected"
            value=""
            className="w-auto"
            onChange={(e) => {
              const v = e.target.value;
              if (v) void bulk("Owner", (card) => changeOwner(card, v === "__none__" ? null : v));
            }}
          >
            <option value="">Owner…</option>
            <option value="__none__">No owner</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName ?? m.email}
              </option>
            ))}
          </Select>
          <Button
            type="button"
            variant="secondary"
            onClick={async () => {
              const n = selectedVisible.length;
              if (
                await confirm({
                  title: `Archive ${n} task${n === 1 ? "" : "s"}?`,
                  description: "They leave the board but can be restored from board settings → Archived cards.",
                  confirmLabel: "Archive",
                })
              ) {
                await bulk("Archive", (card) => archive.mutateAsync({ cardId: card.id, archived: true }));
                setSelected(new Set());
              }
            }}
          >
            Archive
          </Button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="ml-auto flex items-center gap-1 text-sm text-ink-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" /> Clear selection
          </button>
        </div>
      )}

      {/* Table */}
      <div className="thin-scrollbar overflow-x-auto rounded-md border border-line" onPointerMove={onResizeMove} onPointerUp={endResize}>
        <table className="border-collapse text-left" style={{ width: tableWidth, tableLayout: "fixed" }}>
          <caption className="sr-only">Tasks on this board</caption>
          <colgroup>
            <col style={{ width: SELECT_COL_WIDTH }} />
            {columns.map((c) => (
              <col key={c.id} style={{ width: widthOf(c) }} />
            ))}
          </colgroup>
          <thead className="bg-subtle">
            <tr>
              <th scope="col" className="left-0 z-10 bg-subtle px-2 py-2 sm:sticky">
                {canEdit && (
                  <Checkbox
                    aria-label="Select all shown tasks"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(visibleCards.map((c) => c.id)))}
                  />
                )}
              </th>
              {columns.map((c) => {
                const dir = prefs.sort?.key === c.id ? prefs.sort.dir : null;
                const left = stickyLeft.get(c.id);
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
                    className={cn(
                      "relative border-l border-line bg-subtle px-2 py-2 text-xs font-semibold text-ink-muted",
                      left !== undefined && "sm:sticky sm:z-10",
                    )}
                    style={left !== undefined ? { left } : undefined}
                  >
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c)}
                        className="flex w-full min-w-0 items-center gap-1 hover:text-ink"
                        title={`Sort by ${c.label}`}
                      >
                        <span className="truncate">{c.label}</span>
                        {dir === "asc" && <ArrowUp className="h-3 w-3 shrink-0" />}
                        {dir === "desc" && <ArrowDown className="h-3 w-3 shrink-0" />}
                      </button>
                    ) : (
                      <span className="block truncate">{c.label}</span>
                    )}
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Resize ${c.label} column`}
                      aria-valuenow={widthOf(c)}
                      tabIndex={0}
                      onPointerDown={(e) => startResize(e, c)}
                      onKeyDown={(e) => resizeByKeyboard(e, c)}
                      className="absolute top-0 right-0 z-20 h-full w-1.5 cursor-col-resize hover:bg-accent/40 focus:bg-accent/60 focus:outline-none"
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          {groups.map((group) => {
            const isCollapsed = collapsed.has(group.key);
            return (
              <tbody key={group.key}>
                {prefs.groupBy !== "none" && (
                  <tr className="border-t border-line bg-surface">
                    <th colSpan={columns.length + 1} scope="rowgroup" className="px-2 py-1.5 text-left">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsed((prev) => {
                            const next = new Set(prev);
                            if (next.has(group.key)) next.delete(group.key);
                            else next.add(group.key);
                            return next;
                          })
                        }
                        aria-expanded={!isCollapsed}
                        className="flex items-center gap-1 text-sm font-semibold text-ink"
                      >
                        {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        {group.label}
                        <span className="font-normal text-ink-muted">{group.cards.length}</span>
                      </button>
                    </th>
                  </tr>
                )}
                {!isCollapsed &&
                  group.cards.map((card) => {
                    const isSelected = selected.has(card.id);
                    return (
                      <tr
                        key={card.id}
                        className={cn("group border-t border-line", isSelected ? "bg-[#EAF1F6] dark:bg-[#123047]" : "bg-surface hover:bg-subtle/60")}
                      >
                        <td className={cn("left-0 z-[1] px-2 py-1 sm:sticky", isSelected ? "bg-[#EAF1F6] dark:bg-[#123047]" : "bg-surface")}>
                          {canEdit && (
                            <Checkbox
                              aria-label={`Select ${card.key}`}
                              checked={isSelected}
                              onChange={() =>
                                setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(card.id)) next.delete(card.id);
                                  else next.add(card.id);
                                  return next;
                                })
                              }
                            />
                          )}
                        </td>
                        {columns.map((c) => {
                          const left = stickyLeft.get(c.id);
                          return (
                            <td
                              key={c.id}
                              className={cn(
                                "overflow-hidden border-l border-line px-1 py-1",
                                left !== undefined && "z-[1] sm:sticky",
                                left !== undefined && (isSelected ? "bg-[#EAF1F6] dark:bg-[#123047]" : "bg-surface"),
                              )}
                              style={left !== undefined ? { left } : undefined}
                            >
                              {cell(card, c)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
              </tbody>
            );
          })}
        </table>
        {visibleCards.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-ink-muted">
            {cards.length === 0 ? "No tasks on this board yet." : "No tasks match these filters."}
          </p>
        )}
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        {visibleCards.length} of {cards.length} task{cards.length === 1 ? "" : "s"}
        {canEdit && " · Click a cell to edit; labels, collaborators and fields are edited in the task panel."}
      </p>

      {importing && (
        <CsvImportDialog
          boardId={boardId}
          onClose={() => setImporting(false)}
          onImported={(n) => {
            setImporting(false);
            toast(`Imported ${n} task${n === 1 ? "" : "s"}.`, "success");
            refresh();
          }}
        />
      )}

      {openCardId && (
        <CardDetailPanel
          canEdit={canEdit}
          cardId={openCardId}
          cardTypes={cardTypes}
          members={members}
          labels={labels}
          contacts={contacts}
          onClose={() => setOpenCardId(null)}
          onChanged={refresh}
          onOpenCard={setOpenCardId}
        />
      )}
    </div>
  );
}
