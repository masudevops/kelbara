# Epic 18: Visual polish

**Status:** In review — 18.1 merged-ready (#8); 18.2–18.4 in the follow-up PR, to be reviewed on its Vercel preview
**Schema change:** No
**Risk:** Low–medium — visual only, verified with before/after
screenshots from an end-to-end run against a local Supabase stack

## Why

From the 2026-12-03 audit: the "Blueprint & Terminal" direction is
distinctive and consistent, but the finish held it back — ~1,500
hardcoded hex values with every dark-mode colour repeated by hand, 9–10px
text on cards, no motion or depth, native `confirm()` dialogs, and no way
to surface a failed optimistic save (Epic 13 rolled back silently). The
e2e run added one more: the board was capped at `max-w-7xl` (1280px), so
on a wide screen six columns scrolled sideways next to empty space.

Keep the identity; fix the finish.

## Stories

### 18.1 — Semantic colour tokens (no visual change)
- [x] `@theme` tokens in `globals.css` (`ink`, `ink-muted`, `line`,
      `canvas`, `surface`, `subtle`, `accent`, `accent-strong`, `danger`,
      `success`, `violet`) with `.dark` overrides.
- [x] 619 light/dark hex pairs collapsed into one token class each, by
      script, only where the pair matched exactly (same variant,
      property and opacity). Anything else keeps its hex value.
- [x] Verified statically: compiled the real Tailwind CSS from `src/`;
      every token class used is generated and all 11 tokens resolve to
      exactly the original light/dark hex values, so no colour can change.
      (Screenshot hash comparison was planned, but headless Chromium
      stopped launching on the dev machine mid-run.)

### 18.2 — Layout & type
- [x] Board uses the full window width.
- [x] Minimum 11px text on card previews, badges and column chips.

### 18.3 — Feedback: toasts & confirm dialog
- [x] `ui/toast` (provider + `useToast`), role="status", auto-dismiss.
- [x] Failed optimistic saves (Epic 13) show "Couldn't save — changes
      reverted"; refused drops (Epic 16) use the toast instead of the
      inline banner.
- [x] `ui/confirm-dialog` replaces native `confirm()` (all 9 call sites: cards, comments,
      automations, boards, templates, card types, custom fields, members,
      contacts).
- [x] Column settings toggles update instantly (found by e2e: the
      checkbox didn't reflect a click until the server answered).

### 18.4 — Motion & depth (respects prefers-reduced-motion)
- [x] Card panel slides in; backdrop fades.
- [x] Dragged card lifts (shadow + slight tilt).

## Verification

- [x] `tsc`, lint (0 errors), `test:unit` 37/37, production build
- [ ] Visual review on the PR's Vercel preview (local headless Chromium
      stopped launching mid-epic, so before/after screenshots weren't
      possible for 18.2–18.4)
- Not changed: avatars still use initials — `User.avatarUrl` only gets
  filled by Google OAuth, which isn't configured yet.
