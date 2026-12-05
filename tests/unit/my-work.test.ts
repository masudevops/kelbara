import { describe, expect, it } from "vitest";
import { isCardOverdue, localDay } from "@/lib/dates";
import { myWorkSection, type SectionableCard } from "@/lib/myWork";

// 11pm local on 5 Dec 2026: late in the day, where UTC is often tomorrow.
const now = new Date(2026, 11, 5, 23, 0);
const day = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`); // how due dates are stored
const open: SectionableCard = {
  dueDate: null,
  isBlocked: false,
  closed: false,
  cancelled: false,
  awaitingMySignoff: false,
  completedAt: null,
};

describe("isCardOverdue", () => {
  it("compares calendar days: due today isn't overdue, yesterday is", () => {
    expect(localDay(now)).toBe("2026-12-05");
    expect(isCardOverdue(day("2026-12-05"), false, now)).toBe(false);
    expect(isCardOverdue(day("2026-12-04"), false, now)).toBe(true);
    expect(isCardOverdue(day("2026-12-04"), true, now)).toBe(false);
    expect(isCardOverdue(null, false, now)).toBe(false);
  });
});

describe("myWorkSection", () => {
  const section = (o: Partial<SectionableCard>) => myWorkSection({ ...open, ...o }, now);

  it("sorts open work by urgency", () => {
    expect(section({ dueDate: day("2026-12-01") })).toBe("overdue");
    expect(section({ dueDate: day("2026-12-05") })).toBe("today");
    expect(section({ isBlocked: true, dueDate: day("2026-12-09") })).toBe("blocked");
    expect(section({ dueDate: day("2026-12-12") })).toBe("upcoming");
    expect(section({ dueDate: day("2026-12-13") })).toBe("later");
    expect(section({})).toBe("later");
  });

  it("puts sign-off requests first, and overdue before blocked", () => {
    expect(section({ awaitingMySignoff: true, dueDate: day("2026-12-01") })).toBe("signoff");
    expect(section({ isBlocked: true, dueDate: day("2026-12-01") })).toBe("overdue");
  });

  it("shows only recently completed closed work, never cancelled", () => {
    const closed = { closed: true, dueDate: day("2026-12-01") };
    expect(section({ ...closed, completedAt: new Date(2026, 11, 1, 9) })).toBe("completed");
    expect(section({ ...closed, completedAt: new Date(2026, 10, 20) })).toBeNull();
    expect(section({ ...closed, cancelled: true, completedAt: new Date(2026, 11, 5) })).toBeNull();
    expect(section({ ...closed, completedAt: null })).toBeNull();
  });
});

describe("calendar days across time zones", () => {
  const original = process.env.TZ;
  const stored = day("2026-12-08");
  for (const tz of ["America/Los_Angeles", "Asia/Dhaka", "UTC"]) {
    it(`shows the stored day in ${tz}`, async () => {
      process.env.TZ = tz;
      try {
        const { formatDay, dayAsLocalDate, isCardOverdue: overdue } = await import("@/lib/dates");
        expect(formatDay(stored, { month: "short", day: "numeric" })).toMatch(/Dec 8|8 Dec/);
        const local = dayAsLocalDate(stored);
        expect([local.getFullYear(), local.getMonth(), local.getDate()]).toEqual([2026, 11, 8]);
        // Late on the due day, local time: still not overdue.
        expect(overdue(stored, false, new Date(2026, 11, 8, 23, 30))).toBe(false);
        expect(overdue(stored, false, new Date(2026, 11, 9, 0, 30))).toBe(true);
      } finally {
        process.env.TZ = original;
      }
    });
  }
});
