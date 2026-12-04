-- Workspace membership changes (role, status) are for workspace admins only
-- (security follow-up to the board-access review). Before, any member of a
-- workspace could update any membership row in it at the database level;
-- the API only ever changes roles through the admin-only updateRole.
-- Invitations and onboarding insert memberships and member removal deletes
-- them; neither uses UPDATE, so those flows are unaffected. Applied after 002.

create or replace function app.admin_org_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from memberships
  where user_id = app.current_user_id()
    and status = 'ACTIVE'
    and role = 'ADMIN'
$$;

revoke execute on function app.admin_org_ids() from public;
grant execute on function app.admin_org_ids() to app_user, authenticated;

drop policy if exists update_own_org_memberships on memberships;
create policy update_own_org_memberships on memberships for update
  using (organization_id = any (select app.admin_org_ids()))
  with check (organization_id = any (select app.admin_org_ids()));
