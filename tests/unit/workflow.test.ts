import { describe, expect, it } from "vitest";
import { effectiveCategory, isClosedCategory, syncCategory } from "@/lib/workflow";

describe("workflow categories", () => {
  it("uncategorised columns keep their old meaning", () => {
    expect(effectiveCategory({ category: null, isDoneColumn: true })).toBe("COMPLETED");
    expect(effectiveCategory({ category: null, isDoneColumn: false })).toBeNull();
    expect(effectiveCategory({ category: "IN_REVIEW", isDoneColumn: false })).toBe("IN_REVIEW");
  });

  it("completed and cancelled close a task", () => {
    expect(["COMPLETED", "CANCELLED"].every((c) => isClosedCategory(c as never))).toBe(true);
    expect(isClosedCategory("IN_REVIEW")).toBe(false);
    expect(isClosedCategory(null)).toBe(false);
  });

  it("setting a category sets the done flag to match", () => {
    const open = { category: null, isDoneColumn: false };
    expect(syncCategory(open, { category: "CANCELLED" })).toEqual({ category: "CANCELLED", isDoneColumn: true });
    expect(syncCategory({ category: "COMPLETED", isDoneColumn: true }, { category: "IN_REVIEW" })).toEqual({
      category: "IN_REVIEW",
      isDoneColumn: false,
    });
    expect(syncCategory(open, { category: null })).toEqual({ category: null, isDoneColumn: false });
  });

  it("the legacy done toggle keeps the category consistent", () => {
    expect(syncCategory({ category: "IN_PROGRESS", isDoneColumn: false }, { isDoneColumn: true })).toEqual({
      isDoneColumn: true,
      category: "COMPLETED",
    });
    expect(syncCategory({ category: "CANCELLED", isDoneColumn: true }, { isDoneColumn: true })).toEqual({});
    expect(syncCategory({ category: "CANCELLED", isDoneColumn: true }, { isDoneColumn: false })).toEqual({
      isDoneColumn: false,
      category: null,
    });
    expect(syncCategory({ category: "IN_REVIEW", isDoneColumn: false }, {})).toEqual({});
  });
});
