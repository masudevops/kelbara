import { describe, it, expect } from "vitest";
import { parseIdList, prefKey, toggleId } from "@/lib/prefs";

describe("prefs", () => {
  it("scopes keys to the user and the given scope", () => {
    expect(prefKey("u1", "board", "b1", "collapsed")).toBe("kelbara:v1:u1:board:b1:collapsed");
    expect(prefKey("u1", "org", "o1", "density")).not.toBe(prefKey("u2", "org", "o1", "density"));
  });

  it("parses stored id lists defensively", () => {
    expect(parseIdList(null)).toEqual([]);
    expect(parseIdList("not json")).toEqual([]);
    expect(parseIdList('{"a":1}')).toEqual([]);
    expect(parseIdList('["a", 2, "b"]')).toEqual(["a", "b"]);
  });

  it("toggles ids", () => {
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
  });
});
