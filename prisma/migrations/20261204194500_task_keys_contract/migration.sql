-- Human-readable task IDs (roadmap 2.2), contract phase. Run after the
-- 2026-12-task-keys backfill (its post-checks guarantee no NULLs and no
-- duplicates). The unique indexes make collisions impossible at the DB
-- level; the triggers from task_keys_expand keep filling new rows.
ALTER TABLE "boards" ALTER COLUMN "key_prefix" SET NOT NULL;
ALTER TABLE "cards" ALTER COLUMN "key" SET NOT NULL,
ALTER COLUMN "number" SET NOT NULL;
CREATE UNIQUE INDEX "boards_organization_id_key_prefix_key" ON "boards"("organization_id", "key_prefix");
CREATE UNIQUE INDEX "cards_board_id_number_key" ON "cards"("board_id", "number");
CREATE UNIQUE INDEX "cards_organization_id_key_key" ON "cards"("organization_id", "key");
