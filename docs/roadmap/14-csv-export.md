# Epic 14: CSV export

**Status:** In review — built, unit-tested; DB tests written but not yet run
**Schema change:** No
**Risk:** Very low — one new read-only query behind existing RLS; the
file is built client-side

## Why

From the 2026-12-03 audit, and long listed under Phase 2: getting board
data out into a spreadsheet is a routine requirement for construction
and PM buyers (cost reports, handing a punch list to a client, status
for someone without an account). It's cheap because the Backlog already
holds the filtered, sorted card list.

## Scope

- **Export CSV** button on the Backlog view. Exports exactly the rows on
  screen — current filters and sort — so "filter to blocked, export" is
  the whole workflow.
- Columns: title, status (column name), type, priority, assignees
  (members and contacts), labels, start/due date (YYYY-MM-DD), blocked,
  blocked reason, blocked-by card, location, parent, checklist done/total,
  comment count, description, then one column per custom field.
- Custom fields include FORMULA and ROLLUP values, computed the same way
  the card panel computes them. A field only fills cells for its own
  card type; a field name shared by two types is disambiguated as
  "Cost (Task)" / "Cost (Inspection)".
- `customField.listValuesByBoard`: one query for every card's values on a
  board (avoids a per-card N+1), fetched only when someone clicks Export.
  Uses the same evaluator as `listValues`, and the same rollup semantics
  (archived children still count, matching `listValues`).
- CSV hygiene (`src/lib/csv.ts`): RFC 4180 quoting, a UTF-8 BOM so Excel
  reads non-ASCII names correctly, and CSV-injection neutralisation —
  user-written cells starting with `= + - @` get a leading `'` (negative
  numbers are left alone).

## Non-goals

- No server-side/scheduled export, no XLSX, no export from the board,
  calendar or timeline views (they all show the same cards; Backlog is
  the one with filters and sort).
- No comment bodies or activity history in the file.

## Stories

### 14.1 — Board-wide custom field values query
- [x] `customField.listValuesByBoard` + zod schema
- [x] DB tests in `tests/rollup-fields.test.ts`: matches `listValues` for
      every card (incl. FORMULA/ROLLUP); returns nothing to a user outside
      the workspace

### 14.2 — CSV builder + Backlog button
- [x] `src/lib/csv.ts`, `src/components/board/backlogCsv.ts`
- [x] `tests/unit/csv.test.ts` (10 tests): quoting, BOM/CRLF, injection
      guard, row building, field disambiguation, file name
- [x] Export button with pending and error states

## Acceptance criteria

- [x] `lint` / `tsc` / `build` / `test:unit` clean
- [ ] `npm test` (DB-backed) green, including the two new tests
- [ ] Live: export a filtered Backlog with a custom/formula/rollup field;
      open in Excel and Google Sheets — names with accents render, dates
      parse as dates, a title starting with `=` shows as text
