create function public.valid_habit_exemptions(value jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  item jsonb;
  start_day date;
  end_day date;
begin
  if jsonb_typeof(value) is distinct from 'object'
    or jsonb_typeof(value->'skipped') is distinct from 'array'
    or jsonb_typeof(value->'pauses') is distinct from 'array' then
    return false;
  end if;

  for item in select jsonb_array_elements(value->'skipped') loop
    if jsonb_typeof(item) <> 'string' or (item #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return false;
    end if;
    perform (item #>> '{}')::date;
  end loop;

  for item in select jsonb_array_elements(value->'pauses') loop
    if jsonb_typeof(item->'from') is distinct from 'string'
      or item->>'from' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or not (item ? 'until') then
      return false;
    end if;
    start_day := (item->>'from')::date;
    if item->'until' <> 'null'::jsonb then
      if jsonb_typeof(item->'until') <> 'string' or item->>'until' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        return false;
      end if;
      end_day := (item->>'until')::date;
      if end_day <= start_day then
        return false;
      end if;
    end if;
  end loop;
  return true;
exception when data_exception then
  return false;
end;
$$;

revoke execute on function public.valid_habit_exemptions(jsonb) from public, anon;
grant execute on function public.valid_habit_exemptions(jsonb) to authenticated, service_role;
alter table public.habits
  add column exemptions jsonb not null default '{"skipped":[],"pauses":[]}'::jsonb,
  add constraint habit_exemptions_valid check (public.valid_habit_exemptions(exemptions));
