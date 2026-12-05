-- Workstreams (roadmap 2.3): board setup, same rules as columns and card
-- types in 013. Everyone who can read the board sees its workstreams; board
-- managers (configure access) add, rename, reorder and delete them.
-- Applied after 013.

drop policy if exists tenant_isolation on workstreams;
create policy tenant_isolation on workstreams for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on workstreams;
create policy board_insert on workstreams for insert
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = workstreams.board_id and b.organization_id = workstreams.organization_id));
drop policy if exists board_update on workstreams;
create policy board_update on workstreams for update
  using (board_id = any (select app.configurable_board_ids()))
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = workstreams.board_id and b.organization_id = workstreams.organization_id));
drop policy if exists board_delete on workstreams;
create policy board_delete on workstreams for delete
  using (board_id = any (select app.configurable_board_ids()));
