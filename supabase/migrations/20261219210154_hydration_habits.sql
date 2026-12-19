-- Amount logs and dated rules share the habit's owner policy and optimistic revision.
-- Additive defaults leave legacy daily habits and their check-ins untouched.
create function public.valid_habit_tracking(rules jsonb, entries jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare item jsonb; quick jsonb; day jsonb; seen text[] := '{}';
begin
  if jsonb_typeof(rules) is distinct from 'array' or jsonb_typeof(entries) is distinct from 'array' then return false; end if;
  for item in select value from jsonb_array_elements(rules) loop
    if jsonb_typeof(item) is distinct from 'object'
      or coalesce(item->>'effectiveFrom','') !~ '^\d{4}-\d{2}-\d{2}$'
      or (item->>'effectiveFrom') = any(seen)
      or not (item ? 'targetMl')
      or jsonb_typeof(item->'repeatDays') is distinct from 'array'
      or jsonb_typeof(item->'quickAmounts') is distinct from 'array' then return false; end if;
    perform (item->>'effectiveFrom')::date;
    seen := array_append(seen,item->>'effectiveFrom');
    if item->'targetMl' <> 'null'::jsonb and (
      jsonb_typeof(item->'targetMl') <> 'number' or (item->>'targetMl') !~ '^\d+$'
      or (item->>'targetMl')::numeric not between 100 and 100000) then return false; end if;
    if jsonb_array_length(item->'repeatDays') not between 1 and 7 or jsonb_array_length(item->'quickAmounts') > 8 then return false; end if;
    if (select count(distinct value) from jsonb_array_elements(item->'repeatDays')) <> jsonb_array_length(item->'repeatDays') then return false; end if;
    for day in select value from jsonb_array_elements(item->'repeatDays') loop
      if jsonb_typeof(day) <> 'number' or day::text !~ '^[0-6]$' then return false; end if;
    end loop;
    for quick in select value from jsonb_array_elements(item->'quickAmounts') loop
      if jsonb_typeof(quick->'label') is distinct from 'string' or length(quick->>'label') > 40
        or jsonb_typeof(quick->'amountMl') is distinct from 'number' or (quick->>'amountMl') !~ '^\d+$'
        or (quick->>'amountMl')::numeric not between 1 and 100000 then return false; end if;
    end loop;
  end loop;
  seen := '{}';
  for item in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'id') is distinct from 'string'
      or coalesce(item->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
      or jsonb_typeof(item->'recordedAt') is distinct from 'string'
      or jsonb_typeof(item->'amountMl') is distinct from 'number' or (item->>'amountMl') !~ '^\d+$'
      or (item->>'amountMl')::numeric not between 1 and 100000
      or (item->>'id') = any(seen) then return false; end if;
    perform (item->>'id')::uuid;
    perform (item->>'date')::date;
    perform (item->>'recordedAt')::timestamptz;
    seen := array_append(seen,item->>'id');
  end loop;
  return true;
exception when others then return false;
end;
$$;
revoke all on function public.valid_habit_tracking(jsonb,jsonb) from public, anon;
grant execute on function public.valid_habit_tracking(jsonb,jsonb) to authenticated;
alter table public.habits
  add column tracking_rules jsonb not null default '[]'::jsonb,
  add column drink_entries jsonb not null default '[]'::jsonb,
  add constraint habits_tracking_valid check (public.valid_habit_tracking(tracking_rules,drink_entries));
