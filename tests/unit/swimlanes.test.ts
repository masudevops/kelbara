import { describe, expect, it } from "vitest";
import { computeBands, groupCardsByBand } from "@/components/board/swimlanes";
import type { BoardCard } from "@/components/board/types";

const card = (id: string, workstream: BoardCard["workstream"]) => ({ id, workstream }) as BoardCard;

describe("workstream swimlanes (roadmap 2.3)", () => {
  const civil = { id: "w1", name: "Civil", color: "#000" };
  const electrical = { id: "w2", name: "Electrical", color: "#000" };
  const plumbing = { id: "w3", name: "Plumbing", color: "#000" };
  const cards = [card("a", civil), card("b", null), card("c", electrical)];

  it("follows the board's workstream order, only for workstreams in use, then 'No workstream'", () => {
    const bands = computeBands(cards, "workstream", [electrical, plumbing, civil]);
    expect(bands.map((b) => b.label)).toEqual(["Electrical", "Civil", "No workstream"]);
  });

  it("still shows a band for a workstream missing from the list (stale cache)", () => {
    const bands = computeBands(cards, "workstream", [electrical]);
    expect(bands.map((b) => b.label)).toEqual(["Electrical", "Civil", "No workstream"]);
  });

  it("orders cards by band", () => {
    const bands = computeBands(cards, "workstream", [electrical, civil]);
    expect(groupCardsByBand(cards, bands, "workstream").map((c) => c.id)).toEqual(["c", "a", "b"]);
  });
});
