import { describe, expect, it } from "vitest";
import { buildDueDigests, dueLabel, type DueReminderRow } from "@/lib/due-digest";

const NOW = new Date("2026-12-03T13:00:00.000Z");
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const row = (overrides: Partial<DueReminderRow> = {}): DueReminderRow => ({
  user_id: "u1",
  email: "ana@example.com",
  full_name: "Ana",
  organization_id: "o1",
  org_slug: "acme",
  org_name: "Acme Construction",
  card_id: "c1",
  card_title: "Pour slab",
  board_id: "b1",
  due_date: day("2026-12-04"),
  kind: "DUE_SOON",
  ...overrides,
});

describe("dueLabel", () => {
  it("describes the due date relative to today in UTC days", () => {
    expect(dueLabel(day("2026-12-03"), NOW)).toBe("Due today");
    expect(dueLabel(day("2026-12-04"), NOW)).toBe("Due tomorrow");
    expect(dueLabel(day("2026-12-02"), NOW)).toBe("Overdue by 1 day");
    expect(dueLabel(day("2026-11-28"), NOW)).toBe("Overdue by 5 days");
  });
});

describe("buildDueDigests", () => {
  it("sends one email per user, not per card", () => {
    const digests = buildDueDigests(
      [
        row(),
        row({ card_id: "c2", card_title: "Frame walls" }),
        row({ user_id: "u2", email: "bo@example.com", full_name: null }),
      ],
      "https://kelbara.com",
      NOW,
    );
    expect(digests.map((d) => d.to)).toEqual(["ana@example.com", "bo@example.com"]);
    expect(digests[0].html).toContain("Pour slab");
    expect(digests[0].html).toContain("Frame walls");
    expect(digests[1].html).toContain("Hi,");
  });

  it("summarises overdue vs due-soon counts in the subject", () => {
    const [one] = buildDueDigests([row()], "https://kelbara.com", NOW);
    expect(one.subject).toBe("1 due soon: 1 card needs your attention");

    const [mixed] = buildDueDigests(
      [row(), row({ card_id: "c2", kind: "OVERDUE", due_date: day("2026-12-01") })],
      "https://kelbara.com",
      NOW,
    );
    expect(mixed.subject).toBe("1 overdue, 1 due soon: 2 cards need your attention");
  });

  it("groups by workspace, overdue first, with deep links to each card", () => {
    const [digest] = buildDueDigests(
      [
        row({ card_id: "soon", card_title: "Soon" }),
        row({ card_id: "late", card_title: "Late", kind: "OVERDUE", due_date: day("2026-12-01") }),
        row({ card_id: "other", card_title: "Other org", organization_id: "o2", org_slug: "beta", org_name: "Beta Ltd" }),
      ],
      "https://kelbara.com",
      NOW,
    );
    expect(digest.html.indexOf("Late")).toBeLessThan(digest.html.indexOf("Soon"));
    expect(digest.html).toContain("Acme Construction");
    expect(digest.html).toContain("Beta Ltd");
    expect(digest.html).toContain("https://kelbara.com/w/acme/boards/b1?card=late");
    expect(digest.html).toContain("https://kelbara.com/w/beta/boards/b1?card=other");
    expect(digest.html).toContain("https://kelbara.com/w/acme/my-work");
  });

  it("escapes user-written text", () => {
    const [digest] = buildDueDigests(
      [row({ card_title: '<a href="evil">x</a>', full_name: "<b>Ana</b>", org_name: "A&B" })],
      "https://kelbara.com",
      NOW,
    );
    expect(digest.html).not.toContain('<a href="evil">');
    expect(digest.html).toContain("&lt;a href=&quot;evil&quot;&gt;x&lt;/a&gt;");
    expect(digest.html).toContain("&lt;b&gt;Ana&lt;/b&gt;");
    expect(digest.html).toContain("A&amp;B");
  });

  it("returns nothing for no rows", () => {
    expect(buildDueDigests([], "https://kelbara.com", NOW)).toEqual([]);
  });
});
