-- Task dependencies (roadmap 2.5). A dependency links two tasks that may sit
-- on different boards of one workspace, so every policy checks BOTH boards:
--   read:   you can read both tasks' boards
--   add:    you can edit the waiting (blocked) task's board and read the
--           blocker's; the workspace must match (the trigger also checks)
--   remove: you can edit either task's board
-- No UPDATE policy: a dependency is replaced, never edited. Applied after 013.

drop policy if exists tenant_isolation on card_dependencies;
create policy tenant_isolation on card_dependencies for select
  using (board_id = any (select app.readable_board_ids()) and blocker_board_id = any (select app.readable_board_ids()));

drop policy if exists dependency_insert on card_dependencies;
create policy dependency_insert on card_dependencies for insert
  with check (board_id = any (select app.editable_board_ids()) and blocker_board_id = any (select app.readable_board_ids()) and organization_id = any (select app.current_org_ids()));

drop policy if exists dependency_delete on card_dependencies;
create policy dependency_delete on card_dependencies for delete
  using ((board_id = any (select app.editable_board_ids()) or blocker_board_id = any (select app.editable_board_ids())) and board_id = any (select app.readable_board_ids()) and blocker_board_id = any (select app.readable_board_ids()));

-- Would "blocker blocks blocked" close a loop? True when blocked already
-- (transitively) blocks blocker. It must see every dependency, including on
-- boards the caller can't read, or a loop could be built through a hidden
-- board; it returns only a yes/no, never which tasks are involved.
create or replace function app.dependency_creates_cycle(p_blocker text, p_blocked text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive downstream(card_id) as (
    select d.blocked_card_id from card_dependencies d where d.blocker_card_id = p_blocked and d.type = 'BLOCKS'
    union
    select d.blocked_card_id from card_dependencies d join downstream s on d.blocker_card_id = s.card_id where d.type = 'BLOCKS'
  )
  select p_blocker = p_blocked or exists (select 1 from downstream where card_id = p_blocker)
$$;

revoke execute on function app.dependency_creates_cycle(text, text) from public;
grant execute on function app.dependency_creates_cycle(text, text) to app_user;
