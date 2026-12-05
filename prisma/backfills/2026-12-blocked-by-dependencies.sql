-- Task dependencies (roadmap 2.5): every existing "blocked by" link becomes a
-- BLOCKS dependency. Inserts missing pairs only; repeatable. Function from
-- the card_dependencies migration.
-- Run with: db:backfill-sql[:prod] -- 2026-12-blocked-by-dependencies
SELECT public.kelbara_backfill_blocked_by_dependencies();
