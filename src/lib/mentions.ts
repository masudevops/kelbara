/// @mentions in comments (Epic 19).
///
/// Stored in the comment body as `<@userId>` tokens — stable across
/// renames — and rendered as "@Name" everywhere a person sees them (card
/// panel, emails, notifications). The composer works in "@Name" text and
/// converts to tokens on submit (`encodeMentions`), and back for editing
/// (`decodeMentions`). Pure: shared by client and server, unit-tested.

export const MAX_MENTIONS = 20;

const TOKEN = /<@([A-Za-z0-9-]{1,64})>/g;

/// Distinct mentioned user ids, in first-mention order, capped.
export function extractMentionIds(body: string): string[] {
  const ids: string[] = [];
  for (const m of body.matchAll(TOKEN)) {
    if (!ids.includes(m[1])) ids.push(m[1]);
    if (ids.length === MAX_MENTIONS) break;
  }
  return ids;
}

export type MentionSegment = { type: "text"; text: string } | { type: "mention"; userId: string };

/// Splits a stored body into text and mention segments, for rendering.
export function splitMentions(body: string): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    if (m.index! > last) segments.push({ type: "text", text: body.slice(last, m.index) });
    segments.push({ type: "mention", userId: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < body.length) segments.push({ type: "text", text: body.slice(last) });
  return segments;
}

/// Plain-text version for emails and notification messages:
/// "<@u1> can you check?" -> "@Ana Silva can you check?".
export function mentionsToText(body: string, nameOf: (userId: string) => string | undefined): string {
  return body.replace(TOKEN, (_, id: string) => `@${nameOf(id) ?? "someone"}`);
}

export type MentionTarget = { userId: string; label: string };

/// Composer text -> stored body: each "@Label" for a person picked from
/// the mention menu becomes their token. Longest labels first so
/// "@Ana Silva" wins over "@Ana". Only whole labels match (not "@Anabel").
export function encodeMentions(text: string, picked: MentionTarget[]): string {
  const sorted = [...picked].sort((a, b) => b.label.length - a.label.length);
  let out = text;
  for (const { userId, label } of sorted) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`@${escaped}(?![\\p{L}\\p{N}_])`, "gu"), `<@${userId}>`);
  }
  return out;
}

/// Stored body -> composer text for editing, plus the mentions it
/// contains (so they re-encode on save). Unknown ids keep their token,
/// so editing can't silently drop a mention of someone who left.
export function decodeMentions(
  body: string,
  members: MentionTarget[],
): { text: string; picked: MentionTarget[] } {
  const picked: MentionTarget[] = [];
  const text = body.replace(TOKEN, (token, id: string) => {
    const member = members.find((m) => m.userId === id);
    if (!member) return token;
    if (!picked.some((p) => p.userId === id)) picked.push(member);
    return `@${member.label}`;
  });
  return { text, picked };
}

/// The "@partial" being typed right before the caret, if any:
/// "thanks @an|" -> { query: "an", start: 7 }. Requires start-of-text or
/// whitespace before the "@" so emails ("a@b.com") don't trigger it.
export function activeMentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = before.match(/(^|\s)@([\p{L}\p{N}_.\- ]{0,40})$/u);
  if (!m) return null;
  // A space ends the query unless it still matches someone (handled by
  // the caller); here just cap at two words to keep the menu relevant.
  if (m[2].split(" ").length > 2) return null;
  return { query: m[2], start: before.length - m[2].length - 1 };
}
