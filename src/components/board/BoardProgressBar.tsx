"use client";

import { boardProgress } from "@/lib/dashboard-metrics";
import type { BoardColumn } from "./types";

// Open columns alternate between neutral shades so adjacent segments stay
// distinguishable without implying progress; only Done columns are green.
const OPEN_SHADES = ["bg-[#55707D]/45 dark:bg-[#8FA8B3]/45", "bg-[#55707D]/25 dark:bg-[#8FA8B3]/25"];

export function BoardProgressBar({
  columns,
  onSegmentClick,
}: {
  columns: BoardColumn[];
  onSegmentClick: (columnId: string) => void;
}) {
  const total = columns.reduce((sum, col) => sum + col.cards.length, 0);
  if (total === 0) return null;
  const done = columns.filter((c) => c.isDoneColumn).reduce((sum, col) => sum + col.cards.length, 0);
  const hasDoneColumn = columns.some((c) => c.isDoneColumn);
  const progress = boardProgress({ total, completed: done }, hasDoneColumn);

  let openIndex = 0;
  return (
    <div className="mb-3 flex items-center gap-3">
      <div
        className="flex h-2 flex-1 overflow-hidden rounded-full bg-line"
        role="img"
        aria-label={
          progress.kind === "percent"
            ? `${done} of ${total} cards done, ${progress.percent}%`
            : `${total} cards; no Done column`
        }
      >
        {columns.map((col) => {
          const count = col.cards.length;
          if (count === 0) return null;
          const shade = col.isDoneColumn ? "bg-success" : OPEN_SHADES[openIndex++ % OPEN_SHADES.length];
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => onSegmentClick(col.id)}
              title={`${col.name}: ${count} card${count === 1 ? "" : "s"}${col.isDoneColumn ? " (done)" : ""}`}
              aria-label={`${col.name}: ${count} card${count === 1 ? "" : "s"}. Show column`}
              style={{ width: `${(count / total) * 100}%` }}
              className={`h-full transition-opacity hover:opacity-80 ${shade}`}
            />
          );
        })}
      </div>
      <span className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted">
        {progress.kind === "percent" ? (
          <>
            <span className="font-semibold text-ink">{done}</span> of {total} done · {progress.percent}%
          </>
        ) : (
          <>{total} cards · no Done column</>
        )}
      </span>
    </div>
  );
}
