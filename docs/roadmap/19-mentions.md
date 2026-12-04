# Epic 19: @mentions in comments

**Status:** In review — built and tested (unit + DB); needs migration
`20261204010000_add_mention_notification_type` applied before merge
**Schema change:** Additive — `NotificationType` value `MENTION`
**Risk:** Low–medium — mention ids come from an untrusted comment body

## Why

Requested directly: tag team members in a comment so they get an email.
Until now only a card's assignees heard about new comments.

## How it works

- **Composer:** typing `@` in a comment (or while editing one) opens a
  picker of workspace members, filtered as you type; ↑/↓, Enter/Tab to
  pick, Escape closes it without closing the card panel.
- **Storage:** mentions are stored in the body as `<@userId>` tokens, so
  renames don't break old mentions; every display path renders them as
  "@Name" (card panel chip, email text, notification message). A member
  who has since left shows as "@former member". Logic in
  `src/lib/mentions.ts` (pure, unit-tested).
- **Notifications** (`notifyMentions`): email + in-app `MENTION`
  notification ("Alex mentioned you on: Pour slab", deep link to the
  card).
  - Only ACTIVE members of the card's workspace — ids from the body are
    checked server-side, so contacts and outsiders can't be reached.
  - Never the author themselves. Capped at 20 mentions per comment; the
    existing comment rate limit still applies; email text is escaped.
  - A mentioned assignee gets the mention instead of also the generic
    "new comment" email.
  - Editing a comment only notifies people it newly mentions.

## Tests

- `tests/unit/mentions.test.ts` (12): token extraction/cap, encode
  (longest label first, whole labels only), decode round-trip, render,
  caret query detection.
- `tests/mentions.test.ts` (4, DB): member notified; outsider and self
  ignored without failing the comment; mentioned assignee not
  double-notified; edits notify only new mentions.
- Full suite against a local Supabase stack: 145/145.

## Rollout

1. Apply the migration to production (`prisma migrate deploy` via the
   Session-pooler `DIRECT_URL`). No RLS change.
2. Merge (after #8 and #9, which this branch builds on).
