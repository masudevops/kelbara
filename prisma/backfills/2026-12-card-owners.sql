-- Responsible owner (roadmap 2.4): a task whose only assignee is one person
-- gets that person as owner. Tasks with several assignees are not given one.
-- Only fills NULLs; repeatable. Function from the card_owner migration.
-- Run with: db:backfill-sql[:prod] -- 2026-12-card-owners
SELECT public.kelbara_backfill_card_owners();
