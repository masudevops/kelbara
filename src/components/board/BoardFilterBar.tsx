"use client";

import { SlidersHorizontal } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import type { CardTypeOption, LabelOption, MemberOption, WorkstreamOption } from "./types";

export type BoardFilters = {
  assigneeId: string;
  /// Owner's user id, NO_OWNER for tasks without one, "" for any.
  ownerId: string;
  cardTypeId: string;
  /// Workstream id, NO_WORKSTREAM for tasks without one, "" for any.
  workstreamId: string;
  priority: string;
  labelId: string;
  blockedOnly: boolean;
};

export const NO_OWNER = "__none__";
export const NO_WORKSTREAM = "__none__";

export const EMPTY_BOARD_FILTERS: BoardFilters = {
  assigneeId: "",
  ownerId: "",
  cardTypeId: "",
  workstreamId: "",
  priority: "",
  labelId: "",
  blockedOnly: false,
};

export function hasActiveFilters(filters: BoardFilters): boolean {
  return (
    !!filters.assigneeId ||
    !!filters.ownerId ||
    !!filters.cardTypeId ||
    !!filters.workstreamId ||
    !!filters.priority ||
    !!filters.labelId ||
    filters.blockedOnly
  );
}

export function BoardFilterBar({
  filters,
  onChange,
  members,
  cardTypes,
  labels = [],
  workstreams = [],
}: {
  filters: BoardFilters;
  onChange: (filters: BoardFilters) => void;
  members: MemberOption[];
  cardTypes: CardTypeOption[];
  labels?: LabelOption[];
  workstreams?: WorkstreamOption[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SlidersHorizontal className="h-4 w-4 shrink-0 text-ink-muted" />

      <Select
        value={filters.assigneeId}
        onChange={(e) => onChange({ ...filters, assigneeId: e.target.value })}
        className="w-auto"
      >
        <option value="">All assignees</option>
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.fullName ?? m.email}
          </option>
        ))}
      </Select>

      <Select
        value={filters.ownerId}
        onChange={(e) => onChange({ ...filters, ownerId: e.target.value })}
        className="w-auto"
        aria-label="Filter by owner"
      >
        <option value="">Any owner</option>
        <option value={NO_OWNER}>No owner</option>
        {members.map((m) => (
          <option key={m.userId} value={m.userId}>
            {m.fullName ?? m.email}
          </option>
        ))}
      </Select>

      <Select
        value={filters.cardTypeId}
        onChange={(e) => onChange({ ...filters, cardTypeId: e.target.value })}
        className="w-auto"
      >
        <option value="">All types</option>
        {cardTypes.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>

      {workstreams.length > 0 && (
        <Select
          value={filters.workstreamId}
          onChange={(e) => onChange({ ...filters, workstreamId: e.target.value })}
          className="w-auto"
          aria-label="Filter by workstream"
        >
          <option value="">All workstreams</option>
          <option value={NO_WORKSTREAM}>No workstream</option>
          {workstreams.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </Select>
      )}

      <Select
        value={filters.priority}
        onChange={(e) => onChange({ ...filters, priority: e.target.value })}
        className="w-auto"
      >
        <option value="">All priorities</option>
        <option value="URGENT">Urgent</option>
        <option value="HIGH">High</option>
        <option value="MEDIUM">Medium</option>
        <option value="LOW">Low</option>
      </Select>

      {labels.length > 0 && (
        <Select
          value={filters.labelId}
          onChange={(e) => onChange({ ...filters, labelId: e.target.value })}
          className="w-auto"
          aria-label="Filter by label"
        >
          <option value="">All labels</option>
          {labels.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
      )}

      <label className="flex items-center gap-1.5 text-sm text-ink">
        <Checkbox
          checked={filters.blockedOnly}
          onChange={(e) => onChange({ ...filters, blockedOnly: e.target.checked })}
        />
        Blocked only
      </label>

      {hasActiveFilters(filters) && (
        <button
          type="button"
          onClick={() => onChange(EMPTY_BOARD_FILTERS)}
          className="text-sm font-medium text-accent hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

/// Whether a card passes the owner filter.
export function matchesOwner(card: { owner: { id: string } | null }, ownerId: string): boolean {
  if (!ownerId) return true;
  if (ownerId === NO_OWNER) return !card.owner;
  return card.owner?.id === ownerId;
}

/// Whether a card passes the workstream filter.
export function matchesWorkstream(card: { workstream: { id: string } | null }, workstreamId: string): boolean {
  if (!workstreamId) return true;
  if (workstreamId === NO_WORKSTREAM) return !card.workstream;
  return card.workstream?.id === workstreamId;
}
