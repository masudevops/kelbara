-- Integrity checks for 2026-12-blocked-by-dependencies.sql. Each must return 0.
-- pre: self-dependencies
select count(*) from card_dependencies where blocker_card_id = blocked_card_id;
-- post: blocked-by links without a matching dependency
select count(*) from cards c where c.blocked_by_card_id is not null and c.blocked_by_card_id <> c.id and not exists (select 1 from card_dependencies d where d.blocker_card_id = c.blocked_by_card_id and d.blocked_card_id = c.id);
-- post: dependencies whose board ids don't match their cards
select count(*) from card_dependencies d join cards b on b.id = d.blocked_card_id join cards a on a.id = d.blocker_card_id where d.board_id <> b.board_id or d.blocker_board_id <> a.board_id;
-- post: dependencies across workspaces
select count(*) from card_dependencies d join cards b on b.id = d.blocked_card_id join cards a on a.id = d.blocker_card_id where b.organization_id <> d.organization_id or a.organization_id <> d.organization_id;
