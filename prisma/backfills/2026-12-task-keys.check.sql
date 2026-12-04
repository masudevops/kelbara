-- Integrity checks for 2026-12-task-keys.sql. Each must return 0.
-- pre: tasks with a number but no key (or the reverse)
select count(*) from cards where (number is null) <> (key is null);
-- pre: duplicate task numbers on a board
select count(*) from (select board_id, number from cards where number is not null group by 1, 2 having count(*) > 1) d;
-- post: boards without a prefix
select count(*) from boards where key_prefix is null;
-- post: tasks without a number or key
select count(*) from cards where number is null or key is null;
-- post: duplicate task numbers on a board
select count(*) from (select board_id, number from cards group by 1, 2 having count(*) > 1) d;
-- post: duplicate task keys in a workspace
select count(*) from (select organization_id, key from cards group by 1, 2 having count(*) > 1) d;
-- post: duplicate prefixes in a workspace
select count(*) from (select organization_id, key_prefix from boards group by 1, 2 having count(*) > 1) d;
-- post: boards whose counter would reissue a number
select count(*) from boards b where b.next_card_number <= coalesce((select max(c.number) from cards c where c.board_id = b.id), 0);
