-- ------------------------------------------------------------
-- Due-date reminders (Epic 15)
--
-- The one deliberate exception to "all data access goes through
-- withRlsContext": the daily Vercel Cron job
-- (src/app/api/cron/due-reminders/route.ts) runs with no logged-in user,
-- so there's no app.current_user_id() for RLS to scope by. Instead of a
-- service-role key, this SECURITY DEFINER function (owned by postgres,
-- which bypasses RLS) does exactly one job, takes no input, and returns
-- only what the digest email needs:
--
-- 1. Finds cards due today/tomorrow or overdue (UTC dates — users have no
--    timezone setting yet) that aren't archived and aren't in a done
--    column, for each assignee who's a registered user with an ACTIVE
--    membership in the card's org (contacts and removed members skipped).
-- 2. De-dupes against notifications already sent: DUE_SOON at most once
--    per card per user in practice (the 7-day window outlasts the 2-day
--    due-soon window), OVERDUE at most weekly while it stays overdue.
-- 3. Inserts the in-app notifications and returns the same rows.
--
-- Executable by app_user only (not `authenticated`), so the browser can't
-- reach it. Calling it again is harmless: the de-dupe makes it a no-op.
-- ------------------------------------------------------------

create or replace function app.create_due_reminders()
returns table (
  user_id text,
  email text,
  full_name text,
  organization_id text,
  org_slug text,
  org_name text,
  card_id text,
  card_title text,
  board_id text,
  due_date timestamp,
  kind "NotificationType"
)
language sql
volatile
security definer
set search_path = public
as $$
  with candidates as (
    select distinct on (u.id, c.id)
      u.id as user_id,
      u.email,
      u.full_name,
      c.organization_id,
      o.slug as org_slug,
      o.name as org_name,
      c.id as card_id,
      c.title as card_title,
      c.board_id,
      c.due_date,
      (case
        when c.due_date::date < (now() at time zone 'utc')::date then 'OVERDUE'
        else 'DUE_SOON'
      end)::"NotificationType" as kind
    from cards c
    -- Deleting a board archives it; its cards get no more reminders.
    join boards b on b.id = c.board_id and b.archived_at is null
    join columns col on col.id = c.column_id and not col.is_done_column
    join card_assignees ca on ca.card_id = c.id and ca.user_id is not null
    join users u on u.id = ca.user_id
    join memberships m
      on m.user_id = u.id
     and m.organization_id = c.organization_id
     and m.status = 'ACTIVE'
    join organizations o on o.id = c.organization_id
    where c.archived_at is null
      -- only people who can still see the board (board-level access, S3/M8)
      and app.board_readable_by(u.id, c.board_id)
      and c.due_date is not null
      and c.due_date::date <= (now() at time zone 'utc')::date + 1
  ),
  due as (
    select d.*
    from candidates d
    where not exists (
      select 1
      from notifications n
      where n.user_id = d.user_id
        and n.card_id = d.card_id
        and n.type = d.kind
        and n.created_at > now() - interval '7 days'
    )
  ),
  inserted as (
    insert into notifications (id, organization_id, user_id, type, card_id, actor_id, message, created_at)
    select
      gen_random_uuid()::text,
      d.organization_id,
      d.user_id,
      d.kind,
      d.card_id,
      null,
      (case d.kind when 'OVERDUE' then 'Overdue: ' else 'Due soon: ' end) || d.card_title,
      now()
    from due d
    returning 1
  )
  select
    d.user_id, d.email, d.full_name, d.organization_id, d.org_slug, d.org_name,
    d.card_id, d.card_title, d.board_id, d.due_date, d.kind
  from due d
$$;

revoke execute on function app.create_due_reminders() from public;
grant execute on function app.create_due_reminders() to app_user;
