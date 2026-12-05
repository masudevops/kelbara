-- Suggested task-ID prefix for a new board (roadmap 3.1). Templates
-- suggest one (CON, DEV, PRJ); a person may type their own. The answer
-- must account for every board and issued task ID in the workspace,
-- including restricted boards the caller can't read, or two boards could
-- end up issuing the same IDs; so it runs as definer and returns only the
-- prefix, never anything about other boards. Members of the workspace
-- only. A hint that isn't a valid prefix is derived like a board name.
-- Applied after 013.
create or replace function app.suggest_board_prefix(p_org text, p_hint text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base text;
  candidate text;
  n integer := 1;
begin
  if not (p_org = any (select app.current_org_ids())) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;
  base := upper(trim(coalesce(p_hint, '')));
  if base !~ '^[A-Z][A-Z0-9]{1,4}$' then
    return public.kelbara_derive_prefix(p_org, p_hint, null);
  end if;
  candidate := base;
  while exists (select 1 from boards b where b.organization_id = p_org and b.key_prefix = candidate)
     or exists (select 1 from cards c where c.organization_id = p_org and c.key like candidate || '-%') loop
    n := n + 1;
    candidate := left(base, 4) || n::text;
  end loop;
  return candidate;
end
$$;

revoke execute on function app.suggest_board_prefix(text, text) from public;
grant execute on function app.suggest_board_prefix(text, text) to app_user;
