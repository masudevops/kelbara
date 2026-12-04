import { describe, expect, it } from "vitest";
import {
  MAX_MENTIONS,
  activeMentionQuery,
  decodeMentions,
  encodeMentions,
  extractMentionIds,
  mentionsToText,
  splitMentions,
} from "@/lib/mentions";

const ANA = { userId: "11111111-1111-1111-1111-111111111111", label: "Ana Silva" };
const ANAB = { userId: "22222222-2222-2222-2222-222222222222", label: "Ana" };

describe("extractMentionIds", () => {
  it("returns distinct ids in order", () => {
    expect(extractMentionIds(`<@${ANA.userId}> and <@${ANAB.userId}>, again <@${ANA.userId}>`)).toEqual([
      ANA.userId,
      ANAB.userId,
    ]);
  });

  it("caps at MAX_MENTIONS", () => {
    const body = Array.from({ length: 30 }, (_, i) => `<@user-${i}>`).join(" ");
    expect(extractMentionIds(body)).toHaveLength(MAX_MENTIONS);
  });

  it("ignores plain @text", () => {
    expect(extractMentionIds("email me at a@b.com or @Ana")).toEqual([]);
  });
});

describe("encodeMentions / decodeMentions", () => {
  it("encodes picked people, longest label first", () => {
    expect(encodeMentions("@Ana Silva and @Ana, please check", [ANAB, ANA])).toBe(
      `<@${ANA.userId}> and <@${ANAB.userId}>, please check`,
    );
  });

  it("only encodes whole labels", () => {
    expect(encodeMentions("@Anabel is not @Ana", [ANAB])).toBe(`@Anabel is not <@${ANAB.userId}>`);
  });

  it("leaves unpicked @names as text", () => {
    expect(encodeMentions("hey @Bo", [ANA])).toBe("hey @Bo");
  });

  it("round-trips for editing", () => {
    const stored = `<@${ANA.userId}> can you look?`;
    const { text, picked } = decodeMentions(stored, [ANA, ANAB]);
    expect(text).toBe("@Ana Silva can you look?");
    expect(picked).toEqual([ANA]);
    expect(encodeMentions(text, picked)).toBe(stored);
  });

  it("keeps the token for someone no longer in the member list", () => {
    expect(decodeMentions("<@gone-user> hi", [ANA]).text).toBe("<@gone-user> hi");
  });
});

describe("rendering", () => {
  it("splits into text and mention segments", () => {
    expect(splitMentions(`hi <@${ANA.userId}>!`)).toEqual([
      { type: "text", text: "hi " },
      { type: "mention", userId: ANA.userId },
      { type: "text", text: "!" },
    ]);
  });

  it("renders plain text with names, falling back to 'someone'", () => {
    const names: Record<string, string> = { [ANA.userId]: "Ana Silva" };
    expect(mentionsToText(`<@${ANA.userId}> and <@x>`, (id) => names[id])).toBe("@Ana Silva and @someone");
  });
});

describe("activeMentionQuery", () => {
  it("finds the partial being typed", () => {
    expect(activeMentionQuery("thanks @an", 10)).toEqual({ query: "an", start: 7 });
    expect(activeMentionQuery("@", 1)).toEqual({ query: "", start: 0 });
  });

  it("ignores emails and text away from the caret", () => {
    expect(activeMentionQuery("a@b.com", 7)).toBeNull();
    expect(activeMentionQuery("@ana done", 4)).toEqual({ query: "ana", start: 0 });
  });
});
