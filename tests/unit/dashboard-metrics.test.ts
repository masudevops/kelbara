import { describe, it, expect } from "vitest";
import {
  addDays,
  boardProgress,
  calendarDateIn,
  daysUntil,
  dueLabel,
  isPlausibleToday,
  sumCounts,
} from "@/lib/dashboard-metrics";

describe("calendarDateIn", () => {
  // 2026-12-04 03:30 UTC: still Dec 3 in New York, already Dec 4 in Tokyo.
  const instant = new Date("2026-12-04T03:30:00Z");

  it("uses the viewer's time zone, not UTC", () => {
    expect(calendarDateIn("America/New_York", instant)).toBe("2026-12-03");
    expect(calendarDateIn("Asia/Tokyo", instant)).toBe("2026-12-04");
    expect(calendarDateIn("UTC", instant)).toBe("2026-12-04");
  });
});

describe("isPlausibleToday", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  it("accepts any date within a day of the UTC date", () => {
    expect(isPlausibleToday("2026-12-03", now)).toBe(true);
    expect(isPlausibleToday("2026-12-04", now)).toBe(true);
    expect(isPlausibleToday("2026-12-05", now)).toBe(true);
  });
  it("rejects malformed or far-off dates", () => {
    expect(isPlausibleToday("2026-12-07", now)).toBe(false);
    expect(isPlausibleToday("04/12/2026", now)).toBe(false);
    expect(isPlausibleToday("2026-13-40", now)).toBe(false);
  });
});

describe("due dates", () => {
  const due = (iso: string) => new Date(`${iso}T00:00:00Z`);
  it("counts calendar days from the viewer's today", () => {
    expect(daysUntil(due("2026-12-04"), "2026-12-04")).toBe(0);
    expect(daysUntil(due("2026-12-11"), "2026-12-04")).toBe(7);
    expect(daysUntil(due("2026-12-01"), "2026-12-04")).toBe(-3);
  });
  it("labels them", () => {
    expect(dueLabel(due("2026-12-04"), "2026-12-04")).toBe("Due today");
    expect(dueLabel(due("2026-12-05"), "2026-12-04")).toBe("Due tomorrow");
    expect(dueLabel(due("2026-12-08"), "2026-12-04")).toBe("Due in 4 days");
    expect(dueLabel(due("2026-12-03"), "2026-12-04")).toBe("1 day overdue");
    expect(dueLabel(due("2026-11-30"), "2026-12-04")).toBe("4 days overdue");
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-12-29", 7)).toBe("2027-01-05");
  });
});

describe("boardProgress", () => {
  it("shows no percentage for a board without tasks", () => {
    expect(boardProgress({ total: 0, completed: 0 }, true)).toEqual({ kind: "empty" });
  });
  it("shows no percentage when nothing can count as completed", () => {
    expect(boardProgress({ total: 5, completed: 0 }, false)).toEqual({ kind: "no-done-column" });
  });
  it("rounds down, so 100% means every task is done", () => {
    expect(boardProgress({ total: 3, completed: 1 }, true)).toEqual({ kind: "percent", percent: 33, allDone: false });
    expect(boardProgress({ total: 200, completed: 199 }, true)).toEqual({ kind: "percent", percent: 99, allDone: false });
    expect(boardProgress({ total: 4, completed: 4 }, true)).toEqual({ kind: "percent", percent: 100, allDone: true });
  });
});

describe("boardProgress with workflow categories", () => {
  it("leaves cancelled tasks out of completion", () => {
    expect(boardProgress({ total: 5, completed: 2, cancelled: 1 }, true)).toEqual({ kind: "percent", percent: 50, allDone: false });
    expect(boardProgress({ total: 3, completed: 2, cancelled: 1 }, true)).toEqual({ kind: "percent", percent: 100, allDone: true });
    expect(boardProgress({ total: 2, completed: 0, cancelled: 2 }, true)).toEqual({ kind: "empty" });
  });
});

describe("sumCounts", () => {
  const zero = { cancelled: 0, notStarted: 0, inProgress: 0, inReview: 0 };
  it("adds boards up; blocked and overdue may overlap and are not exclusive", () => {
    const totals = sumCounts([
      { total: 4, open: 3, completed: 1, blocked: 2, overdue: 2, ...zero, inProgress: 2 },
      { total: 0, open: 0, completed: 0, blocked: 0, overdue: 0, ...zero },
      { total: 3, open: 2, completed: 0, blocked: 1, overdue: 0, ...zero, cancelled: 1, notStarted: 1 },
    ]);
    expect(totals).toEqual({
      total: 7, open: 5, completed: 1, blocked: 3, overdue: 2, cancelled: 1, notStarted: 1, inProgress: 2, inReview: 0,
    });
    expect(totals.open + totals.completed + totals.cancelled).toBe(totals.total);
  });
});
