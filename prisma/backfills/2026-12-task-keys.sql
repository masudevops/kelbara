-- Human-readable task IDs (roadmap 2.2): give existing boards a prefix and
-- number existing tasks by creation time. Only fills NULLs; repeatable (a
-- second run changes nothing). Functions come from the task_keys_expand
-- migration. Run with: db:backfill-sql[:prod] -- 2026-12-task-keys
SELECT public.kelbara_assign_board_prefixes();
SELECT public.kelbara_number_existing_cards();
