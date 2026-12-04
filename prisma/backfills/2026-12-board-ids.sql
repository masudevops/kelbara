-- Board access (roadmap S3/M8): fill board_id on existing rows from the
-- authoritative parent (the card; the card type for field definitions).
-- Only rows where board_id IS NULL, only the board_id column. Repeatable:
-- a second run updates nothing. Rows written concurrently are filled by the
-- kelbara_board_id triggers from the expand migration.
-- Run with: db:backfill-sql[:prod] -- 2026-12-board-ids (checks in .check.sql).

UPDATE comments t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE checklist_items t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE attachments t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE card_assignees t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE custom_field_values t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE card_labels t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE audit_logs t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE notifications t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE automation_runs t SET board_id = c.board_id FROM cards c WHERE c.id = t.card_id AND t.board_id IS NULL;
UPDATE custom_field_definitions t SET board_id = ct.board_id FROM card_types ct WHERE ct.id = t.card_type_id AND t.board_id IS NULL;
