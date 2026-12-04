-- Board-level access (roadmap S3/M8). Applied after 002 (which recreates
-- org-wide `tenant_isolation` policies on every run): this file redefines
-- `tenant_isolation` on board-owned tables as the board-aware READ policy and
-- adds per-command write policies, so no org-wide grant survives. Permissive
-- policies are OR-ed, which is why the names must match.
--
-- Effective access (mirrored in src/server/board-access.ts):
--   workspace ADMIN            → manage every board in the workspace
--   WORKSPACE board, member    → read + edit (unchanged from before)
--   board_members row          → its role (VIEWER read, EDITOR edit,
--                                MANAGER manage); on a WORKSPACE board it can
--                                only raise access
--   RESTRICTED board, no row   → nothing (not even its name)
--
-- Sets are computed once per statement (`= any (select app.x())`), and every
-- policy is a single-table check on an indexed board_id.

create or replace function app.readable_board_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select b.id
  from boards b
  join memberships m
    on m.organization_id = b.organization_id
   and m.user_id = app.current_user_id()
   and m.status = 'ACTIVE'
  where b.visibility = 'WORKSPACE'
     or m.role = 'ADMIN'
     or exists (select 1 from board_members bm where bm.board_id = b.id and bm.user_id = m.user_id)
$$;

create or replace function app.editable_board_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select b.id
  from boards b
  join memberships m
    on m.organization_id = b.organization_id
   and m.user_id = app.current_user_id()
   and m.status = 'ACTIVE'
  where b.visibility = 'WORKSPACE'
     or m.role = 'ADMIN'
     or exists (
       select 1 from board_members bm
       where bm.board_id = b.id and bm.user_id = m.user_id and bm.role in ('EDITOR', 'MANAGER')
     )
$$;

create or replace function app.manageable_board_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select b.id
  from boards b
  join memberships m
    on m.organization_id = b.organization_id
   and m.user_id = app.current_user_id()
   and m.status = 'ACTIVE'
  where m.role = 'ADMIN'
     or exists (
       select 1 from board_members bm
       where bm.board_id = b.id and bm.user_id = m.user_id and bm.role = 'MANAGER'
     )
$$;

-- Board setup (columns, card types, custom fields): managers and admins,
-- plus every member of a WORKSPACE board (unchanged from before).
create or replace function app.configurable_board_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select b.id
  from boards b
  join memberships m
    on m.organization_id = b.organization_id
   and m.user_id = app.current_user_id()
   and m.status = 'ACTIVE'
  where b.visibility = 'WORKSPACE'
     or m.role = 'ADMIN'
     or exists (
       select 1 from board_members bm
       where bm.board_id = b.id and bm.user_id = m.user_id and bm.role = 'MANAGER'
     )
$$;

-- For privileged code paths acting on behalf of someone else (cron
-- reminders, automation targets, notification fan-out): can this user read
-- this board right now?
create or replace function app.board_readable_by(p_user text, p_board text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from boards b
    join memberships m
      on m.organization_id = b.organization_id
     and m.user_id = p_user
     and m.status = 'ACTIVE'
    where b.id = p_board
      and (
        b.visibility = 'WORKSPACE'
        or m.role = 'ADMIN'
        or exists (select 1 from board_members bm where bm.board_id = b.id and bm.user_id = p_user)
      )
  )
$$;

revoke execute on function app.readable_board_ids() from public;
revoke execute on function app.editable_board_ids() from public;
revoke execute on function app.manageable_board_ids() from public;
revoke execute on function app.configurable_board_ids() from public;
revoke execute on function app.board_readable_by(text, text) from public;
grant execute on function app.readable_board_ids() to app_user, authenticated;
grant execute on function app.editable_board_ids() to app_user, authenticated;
grant execute on function app.manageable_board_ids() to app_user, authenticated;
grant execute on function app.configurable_board_ids() to app_user, authenticated;
grant execute on function app.board_readable_by(text, text) to app_user;

-- boards
drop policy if exists tenant_isolation on boards;
create policy tenant_isolation on boards for select
  -- WORKSPACE boards straight from the row itself, so a just-inserted board
  -- passes the RETURNING check (the function only sees the statement's
  -- snapshot); RESTRICTED boards via the function.
  using (
    (visibility = 'WORKSPACE' and organization_id = any (select app.current_org_ids()))
    or id = any (select app.readable_board_ids())
  );
drop policy if exists board_insert on boards;
create policy board_insert on boards for insert
  with check (organization_id = any (select app.current_org_ids()));
drop policy if exists board_update on boards;
create policy board_update on boards for update
  using (id = any (select app.editable_board_ids()))
  with check (id = any (select app.editable_board_ids()) and organization_id = any (select app.current_org_ids()));
drop policy if exists board_delete on boards;
create policy board_delete on boards for delete
  using (id = any (select app.manageable_board_ids()));

-- columns
drop policy if exists tenant_isolation on columns;
create policy tenant_isolation on columns for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on columns;
create policy board_insert on columns for insert
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = columns.board_id and b.organization_id = columns.organization_id));
drop policy if exists board_update on columns;
create policy board_update on columns for update
  using (board_id = any (select app.configurable_board_ids()))
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = columns.board_id and b.organization_id = columns.organization_id));
drop policy if exists board_delete on columns;
create policy board_delete on columns for delete
  using (board_id = any (select app.configurable_board_ids()));

-- card_types
drop policy if exists tenant_isolation on card_types;
create policy tenant_isolation on card_types for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on card_types;
create policy board_insert on card_types for insert
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = card_types.board_id and b.organization_id = card_types.organization_id));
drop policy if exists board_update on card_types;
create policy board_update on card_types for update
  using (board_id = any (select app.configurable_board_ids()))
  with check (board_id = any (select app.configurable_board_ids()) and exists (select 1 from boards b where b.id = card_types.board_id and b.organization_id = card_types.organization_id));
drop policy if exists board_delete on card_types;
create policy board_delete on card_types for delete
  using (board_id = any (select app.configurable_board_ids()));

-- cards
drop policy if exists tenant_isolation on cards;
create policy tenant_isolation on cards for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on cards;
create policy board_insert on cards for insert
  with check (board_id = any (select app.editable_board_ids()) and exists (select 1 from boards b where b.id = cards.board_id and b.organization_id = cards.organization_id));
drop policy if exists board_update on cards;
create policy board_update on cards for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()) and exists (select 1 from boards b where b.id = cards.board_id and b.organization_id = cards.organization_id));
drop policy if exists board_delete on cards;
create policy board_delete on cards for delete
  using (board_id = any (select app.editable_board_ids()));

-- automations
drop policy if exists tenant_isolation on automations;
create policy tenant_isolation on automations for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on automations;
create policy board_insert on automations for insert
  with check (board_id = any (select app.manageable_board_ids()) and exists (select 1 from boards b where b.id = automations.board_id and b.organization_id = automations.organization_id));
drop policy if exists board_update on automations;
create policy board_update on automations for update
  using (board_id = any (select app.manageable_board_ids()))
  with check (board_id = any (select app.manageable_board_ids()) and exists (select 1 from boards b where b.id = automations.board_id and b.organization_id = automations.organization_id));
drop policy if exists board_delete on automations;
create policy board_delete on automations for delete
  using (board_id = any (select app.manageable_board_ids()));

-- comments
drop policy if exists tenant_isolation on comments;
create policy tenant_isolation on comments for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on comments;
create policy board_insert on comments for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on comments;
create policy board_update on comments for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on comments;
create policy board_delete on comments for delete
  using (board_id = any (select app.editable_board_ids()));

-- checklist_items
drop policy if exists tenant_isolation on checklist_items;
create policy tenant_isolation on checklist_items for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on checklist_items;
create policy board_insert on checklist_items for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on checklist_items;
create policy board_update on checklist_items for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on checklist_items;
create policy board_delete on checklist_items for delete
  using (board_id = any (select app.editable_board_ids()));

-- attachments
drop policy if exists tenant_isolation on attachments;
create policy tenant_isolation on attachments for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on attachments;
create policy board_insert on attachments for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on attachments;
create policy board_update on attachments for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on attachments;
create policy board_delete on attachments for delete
  using (board_id = any (select app.editable_board_ids()));

-- card_assignees
drop policy if exists tenant_isolation on card_assignees;
create policy tenant_isolation on card_assignees for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on card_assignees;
create policy board_insert on card_assignees for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on card_assignees;
create policy board_update on card_assignees for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on card_assignees;
create policy board_delete on card_assignees for delete
  using (board_id = any (select app.editable_board_ids()));

-- custom_field_values
drop policy if exists tenant_isolation on custom_field_values;
create policy tenant_isolation on custom_field_values for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on custom_field_values;
create policy board_insert on custom_field_values for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on custom_field_values;
create policy board_update on custom_field_values for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on custom_field_values;
create policy board_delete on custom_field_values for delete
  using (board_id = any (select app.editable_board_ids()));

-- card_labels
drop policy if exists tenant_isolation on card_labels;
create policy tenant_isolation on card_labels for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on card_labels;
create policy board_insert on card_labels for insert
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_update on card_labels;
create policy board_update on card_labels for update
  using (board_id = any (select app.editable_board_ids()))
  with check (board_id = any (select app.editable_board_ids()));
drop policy if exists board_delete on card_labels;
create policy board_delete on card_labels for delete
  using (board_id = any (select app.editable_board_ids()));

-- custom_field_definitions
drop policy if exists tenant_isolation on custom_field_definitions;
create policy tenant_isolation on custom_field_definitions for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_insert on custom_field_definitions;
create policy board_insert on custom_field_definitions for insert
  with check (board_id = any (select app.configurable_board_ids()));
drop policy if exists board_update on custom_field_definitions;
create policy board_update on custom_field_definitions for update
  using (board_id = any (select app.configurable_board_ids()))
  with check (board_id = any (select app.configurable_board_ids()));
drop policy if exists board_delete on custom_field_definitions;
create policy board_delete on custom_field_definitions for delete
  using (board_id = any (select app.configurable_board_ids()));

-- audit_logs: workspace-level rows (no board) stay workspace-visible
drop policy if exists tenant_isolation on audit_logs;
create policy tenant_isolation on audit_logs for select
  using ((board_id is null and organization_id = any (select app.current_org_ids())) or board_id = any (select app.readable_board_ids()));
drop policy if exists audit_insert on audit_logs;
create policy audit_insert on audit_logs for insert
  with check ((board_id is null and organization_id = any (select app.current_org_ids())) or board_id = any (select app.editable_board_ids()));
drop policy if exists audit_update on audit_logs;
create policy audit_update on audit_logs for update
  using ((board_id is null and organization_id = any (select app.current_org_ids())) or board_id = any (select app.editable_board_ids()))
  with check ((board_id is null and organization_id = any (select app.current_org_ids())) or board_id = any (select app.editable_board_ids()));
drop policy if exists audit_delete on audit_logs;
create policy audit_delete on audit_logs for delete
  -- Audit history is append-only for users (cascades run as the owner).
  using (false);

-- notifications: still only your own, and only while you can read the board
drop policy if exists select_own_notifications on notifications;
create policy select_own_notifications on notifications for select
  using (user_id = app.current_user_id() and (board_id is null or board_id = any (select app.readable_board_ids())));

-- board_members: managers manage; only active members of the board's workspace
drop policy if exists tenant_isolation on board_members;
create policy tenant_isolation on board_members for select
  using (board_id = any (select app.readable_board_ids()));
drop policy if exists board_members_insert on board_members;
create policy board_members_insert on board_members for insert
  with check (board_id = any (select app.manageable_board_ids()) and exists (select 1 from boards b where b.id = board_members.board_id and b.organization_id = board_members.organization_id) and exists (select 1 from memberships m where m.organization_id = board_members.organization_id and m.user_id = board_members.user_id and m.status = 'ACTIVE'));
drop policy if exists board_members_update on board_members;
create policy board_members_update on board_members for update
  using (board_id = any (select app.manageable_board_ids()))
  with check (board_id = any (select app.manageable_board_ids()) and exists (select 1 from boards b where b.id = board_members.board_id and b.organization_id = board_members.organization_id) and exists (select 1 from memberships m where m.organization_id = board_members.organization_id and m.user_id = board_members.user_id and m.status = 'ACTIVE'));
drop policy if exists board_members_delete on board_members;
create policy board_members_delete on board_members for delete
  using (board_id = any (select app.manageable_board_ids()));

-- Only board managers and workspace admins may change a board's visibility
-- (edit access to the board row isn't enough). Privileged connections with
-- no signed-in user (migrations, ops scripts) are exempt.
create or replace function app.guard_board_visibility()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.visibility is distinct from old.visibility
     and app.current_user_id() is not null
     and not (new.id = any (select app.manageable_board_ids())) then
    raise exception 'kelbara: only board managers and workspace admins can change board visibility';
  end if;
  return new;
end $$;

create or replace trigger kelbara_guard_board_visibility
  before update of visibility on boards
  for each row execute function app.guard_board_visibility();
