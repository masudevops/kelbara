-- Integrity checks for 2026-12-card-owners.sql. Each must return 0.
-- pre: owners who aren't assigned to their task
select count(*) from cards c where c.owner_id is not null and not exists (select 1 from card_assignees a where a.card_id = c.id and a.user_id = c.owner_id);
-- post: owners who aren't assigned to their task
select count(*) from cards c where c.owner_id is not null and not exists (select 1 from card_assignees a where a.card_id = c.id and a.user_id = c.owner_id);
-- post: tasks whose only assignee is one person but have no owner
select count(*) from cards c where c.owner_id is null and (select count(*) from card_assignees a where a.card_id = c.id) = 1 and (select count(a.user_id) from card_assignees a where a.card_id = c.id) = 1;
