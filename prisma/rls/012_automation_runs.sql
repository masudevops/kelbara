-- ------------------------------------------------------------
-- Overdue automations (Epic 17)
--
-- automation_runs: standard tenant isolation — members can read their
-- org's run history; only the function below ever writes to it.
-- ------------------------------------------------------------

alter table automation_runs enable row level security;

drop policy if exists tenant_isolation on automation_runs;
create policy tenant_isolation on automation_runs for select
  -- Read-only for users: runs are written only by app.run_overdue_automations().
  using (board_id = any (select app.readable_board_ids()));

-- ------------------------------------------------------------
-- app.run_overdue_automations()
--
-- Same trust model as app.create_due_reminders() (011): called by the
-- daily cron with no logged-in user, SECURITY DEFINER, no input,
-- executable by app_user only. Applies every enabled CARD_OVERDUE
-- automation to the cards on its board that are past due (UTC day), not
-- archived and not in a done column — once per (automation, card, due
-- date): automation_runs records each application, so a run is repeated
-- only if the due date changes and lapses again.
--
-- Only ADD_LABEL and ASSIGN_USER are valid for this trigger (enforced in
-- src/server/routers/automation.ts): MOVE_TO_COLUMN needs fractional
-- position maths that belongs in app code, and NOTIFY_ASSIGNEE would
-- duplicate Epic 15's OVERDUE reminder. ASSIGN_USER skips a target who
-- is no longer an ACTIVE member. Nothing done here fires other
-- automations (no chaining).
--
-- Returns one row per application, for the cron's counts.
-- ------------------------------------------------------------

create or replace function app.run_overdue_automations()
returns table (
  automation_id text,
  organization_id text,
  card_id text,
  action "AutomationAction"
)
language sql
volatile
security definer
set search_path = public
as $$
  with due as (
    select
      a.id as automation_id,
      a.organization_id,
      a.name as automation_name,
      a.action,
      a.action_label_id,
      a.action_user_id,
      c.id as card_id,
      c.title as card_title,
      c.due_date
    from automations a
    join cards c on c.board_id = a.board_id
    -- Deleting a board archives it; its automations stop firing.
    join boards b on b.id = c.board_id and b.archived_at is null
    join columns col on col.id = c.column_id and not col.is_done_column
    where a.enabled
      and a.trigger_type = 'CARD_OVERDUE'
      and a.action in ('ADD_LABEL', 'ASSIGN_USER')
      and c.archived_at is null
      and c.due_date is not null
      and c.due_date::date < (now() at time zone 'utc')::date
      and not exists (
        select 1 from automation_runs r
        where r.automation_id = a.id and r.card_id = c.id and r.due_date = c.due_date
      )
      -- ASSIGN_USER only for a target who's still an active member.
      and (
        a.action <> 'ASSIGN_USER'
        or exists (
          select 1 from memberships m
          where m.user_id = a.action_user_id
            and m.organization_id = a.organization_id
            and m.status = 'ACTIVE'
        )
        -- and who can see the board (board-level access, S3/M8)
        and app.board_readable_by(a.action_user_id, c.board_id)
      )
  ),
  runs as (
    insert into automation_runs (id, organization_id, automation_id, card_id, due_date, created_at)
    select gen_random_uuid()::text, d.organization_id, d.automation_id, d.card_id, d.due_date, now()
    from due d
    on conflict (automation_id, card_id, due_date) do nothing
    returning 1
  ),
  labels as (
    insert into card_labels (card_id, label_id)
    select d.card_id, d.action_label_id
    from due d
    where d.action = 'ADD_LABEL' and d.action_label_id is not null
    on conflict do nothing
    returning card_id
  ),
  assigned as (
    insert into card_assignees (id, organization_id, card_id, user_id, created_at)
    select gen_random_uuid()::text, d.organization_id, d.card_id, d.action_user_id, now()
    from due d
    where d.action = 'ASSIGN_USER' and d.action_user_id is not null
    on conflict (card_id, user_id) do nothing
    returning card_id, user_id
  ),
  notified as (
    insert into notifications (id, organization_id, user_id, type, card_id, actor_id, message, created_at)
    select gen_random_uuid()::text, d.organization_id, a.user_id, 'AUTOMATION', a.card_id, null,
           'Automation "' || d.automation_name || '" assigned you an overdue card: ' || d.card_title, now()
    from assigned a
    join due d on d.card_id = a.card_id and d.action_user_id = a.user_id and d.action = 'ASSIGN_USER'
    returning 1
  ),
  audited as (
    insert into audit_logs (id, organization_id, actor_id, action, entity_type, entity_id, card_id, metadata, created_at)
    select
      gen_random_uuid()::text,
      d.organization_id,
      null,
      (case d.action when 'ASSIGN_USER' then 'CARD_ASSIGNED' else 'CARD_UPDATED' end)::"AuditAction",
      'card',
      d.card_id,
      d.card_id,
      jsonb_build_object(
        'automationId', d.automation_id,
        'automationName', d.automation_name,
        'trigger', 'CARD_OVERDUE'
      ) || (case d.action when 'ADD_LABEL' then jsonb_build_object('labelIds', jsonb_build_array(d.action_label_id)) else '{}'::jsonb end),
      now()
    from due d
    returning 1
  )
  select d.automation_id, d.organization_id, d.card_id, d.action
  from due d
$$;

revoke execute on function app.run_overdue_automations() from public;
grant execute on function app.run_overdue_automations() to app_user;
