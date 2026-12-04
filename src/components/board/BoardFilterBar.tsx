"use client";

import { SlidersHorizontal } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import type { CardTypeOption, LabelOption, MemberOption } from "./types";

export type BoardFilters = {
  assigneeId: string;
  cardTypeId: string;
  priority: string;
  labelId: string;
  blockedOnly: boolean;
};

export const EMPTY_BOARD_FILTERS: BoardFilters = {
  assigneeId: "",
  cardTypeId: "",
  priority: "",
  labelId: "",
  blockedOnly: false,
};

export function hasActiveFilters(filters: BoardFilters): boolean {
  return !!filters.assigneeId || !!filters.cardTypeId || !!filters.priority || !!filters.labelId || filters.blockedOnly;
}

export function BoardFilterBar({
  filters,
  onChange,
  members,
  cardTypes,
  labels = [],
}: {
  filters: BoardFilters;
  onChange: (filters: BoardFilters) => void;
  members: MemberOption[];
  cardTypes: CardTypeOption[];
  labels?: LabelOption[];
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
