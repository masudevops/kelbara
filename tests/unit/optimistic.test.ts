import { describe, expect, it } from "vitest";
import { generateKeyBetween } from "fractional-indexing";
import {
  addCardToColumn,
  applyBlockedPatch,
  applyCardPatch,
  isTempId,
  makeTempBoardCard,
  removeById,
  removeCardFromColumns,
  setChecklistItemDone,
  tempId,
} from "@/lib/optimistic";
import type { BoardColumn } from "@/components/board/types";

// Pure-logic tests: no database, safe to run in CI (tests/unit/ only).

const baseCard = {
  id: "c1",
  title: "Pour slab",
  description: "Level 2",
  priority: "MEDIUM" as const,
  startDate: null as Date | null,
  dueDate: new Date("2026-12-10T00:00:00.000Z") as Date | null,
  cardTypeId: "t1" as string | null,
  workstreamId: null as string | null,
  location: null as string | null,
  parentCardId: null as string | null,
  isBlocked: false,
  blockedReason: null as string | null,
  blockedByCardId: null as string | null,
  blockedByCard: null as { id: string; title: string } | null,
  checklistItems: [
    { id: "i1", isDone: false },
    { id: "i2", isDone: true },
  ],
};

describe("applyCardPatch", () => {
  it("changes only the fields present in the patch", () => {
    const next = applyCardPatch(baseCard, { priority: "URGENT" });
    expect(next.priority).toBe("URGENT");
    expect(next.title).toBe("Pour slab");
    expect(next.dueDate).toBe(baseCard.dueDate);
  });

  it("converts ISO date strings to Dates and null clears them", () => {
    const next = applyCardPatch(baseCard, { startDate: "2026-12-01T00:00:00.000Z", dueDate: null });
    expect(next.startDate).toBeInstanceOf(Date);
    expect(next.startDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(next.dueDate).toBeNull();
  });

  it("distinguishes an explicit null from an absent field", () => {
    expect(applyCardPatch(baseCard, { cardTypeId: null }).cardTypeId).toBeNull();
    expect(applyCardPatch(baseCard, {}).cardTypeId).toBe("t1");
  });

  it("does not mutate the input", () => {
    applyCardPatch(baseCard, { title: "Changed" });
    expect(baseCard.title).toBe("Pour slab");
  });
});

describe("applyBlockedPatch", () => {
  it("blocks with a reason and linked card", () => {
    const next = applyBlockedPatch(baseCard, { isBlocked: true, blockedReason: "Inspection", blockedByCardId: "c9" });
    expect(next).toMatchObject({ isBlocked: true, blockedReason: "Inspection", blockedByCardId: "c9" });
    // Title of the new link is unknown until the refetch.
    expect(next.blockedByCard).toBeNull();
  });

  it("unblocking clears reason and link, like the server does", () => {
    const blocked = {
      ...baseCard,
      isBlocked: true,
      blockedReason: "Inspection",
      blockedByCardId: "c9",
      blockedByCard: { id: "c9", title: "Inspect" },
    };
    const next = applyBlockedPatch(blocked, { isBlocked: false, blockedReason: "ignored", blockedByCardId: "c9" });
    expect(next).toMatchObject({ isBlocked: false, blockedReason: null, blockedByCardId: null, blockedByCard: null });
  });

  it("keeps the linked card's title when the link is unchanged", () => {
    const blocked = { ...baseCard, isBlocked: true, blockedByCardId: "c9", blockedByCard: { id: "c9", title: "Inspect" } };
    const next = applyBlockedPatch(blocked, { isBlocked: true, blockedReason: "New reason", blockedByCardId: "c9" });
    expect(next.blockedByCard).toEqual({ id: "c9", title: "Inspect" });
  });
});

describe("checklist helpers", () => {
  it("toggles one item", () => {
    const next = setChecklistItemDone(baseCard, "i1", true);
    expect(next.checklistItems.map((i) => i.isDone)).toEqual([true, true]);
  });

  it("removes by id", () => {
    expect(removeById(baseCard.checklistItems, "i1").map((i) => i.id)).toEqual(["i2"]);
  });
});

describe("temp ids", () => {
  it("are recognisable and unique", () => {
    const a = tempId();
    const b = tempId();
    expect(isTempId(a)).toBe(true);
    expect(a).not.toBe(b);
    expect(isTempId("clx0abc123")).toBe(false);
  });
});

describe("board placeholders", () => {
  const p1 = generateKeyBetween(null, null);
  const p2 = generateKeyBetween(p1, null);
  const column = (overrides: Partial<BoardColumn> = {}): BoardColumn => ({
    id: "col1",
    name: "To Do",
    isDoneColumn: false,
    category: null,
    isBlockedColumn: false,
    requiresApproval: false,
    position: "a0",
    cards: [
      makeTempBoardCard(
        { id: "col1", name: "", isDoneColumn: false, category: null, isBlockedColumn: false, requiresApproval: false, position: "a0", cards: [] },
        "x",
      ),
    ].map((c, i) => ({ ...c, id: `real${i}`, position: [p1, p2][i] })),
    ...overrides,
  });

  it("positions a new card after the column's last card, like card.create", () => {
    const col = column();
    const temp = makeTempBoardCard(col, "New card");
    expect(temp.position > col.cards[col.cards.length - 1].position).toBe(true);
    expect(isTempId(temp.id)).toBe(true);
  });

  it("starts blocked in a blocked column, like card.create", () => {
    expect(makeTempBoardCard(column({ isBlockedColumn: true }), "x").isBlocked).toBe(true);
    expect(makeTempBoardCard(column(), "x").isBlocked).toBe(false);
  });

  it("adds to and removes from the right column", () => {
    const columns = [column(), column({ id: "col2", cards: [] })];
    const temp = makeTempBoardCard(columns[1], "New");
    const added = addCardToColumn(columns, "col2", temp);
    expect(added[1].cards.map((c) => c.id)).toEqual([temp.id]);
    expect(added[0]).toBe(columns[0]);
    expect(removeCardFromColumns(added, temp.id)[1].cards).toEqual([]);
  });
});
