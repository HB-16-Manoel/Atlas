-- Reuse the existing habit columns, owner policies, and revision checks.
create or replace function public.valid_habit_tracking(rules jsonb, entries jsonb)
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
    if item ? 'counter' and (
      item->'targetMl' <> 'null'::jsonb
      or jsonb_typeof(item->'counter') is distinct from 'object'
      or jsonb_typeof(item->'counter'->'target') is distinct from 'number'
      or (item->'counter'->>'target')::numeric not between 0.001 and 100000
      or (item->'counter'->>'target')::numeric <> round((item->'counter'->>'target')::numeric,3)
      or jsonb_typeof(item->'counter'->'unit') is distinct from 'string'
      or length(item->'counter'->>'unit') > 24) then return false; end if;
    if jsonb_array_length(item->'repeatDays') not between 1 and 7 or jsonb_array_length(item->'quickAmounts') > 8 then return false; end if;
    if (select count(distinct value) from jsonb_array_elements(item->'repeatDays')) <> jsonb_array_length(item->'repeatDays') then return false; end if;
    for day in select value from jsonb_array_elements(item->'repeatDays') loop
      if jsonb_typeof(day) <> 'number' or day::text !~ '^[0-6]$' then return false; end if;
    end loop;
    for quick in select value from jsonb_array_elements(item->'quickAmounts') loop
      if jsonb_typeof(quick->'label') is distinct from 'string' or length(quick->>'label') > 40
        or jsonb_typeof(quick->'amountMl') is distinct from 'number'
        or (quick->>'amountMl')::numeric not between 0.001 and 100000
        or (quick->>'amountMl')::numeric <> round((quick->>'amountMl')::numeric,3)
        or (not (item ? 'counter') and (quick->>'amountMl')::numeric <> trunc((quick->>'amountMl')::numeric)) then return false; end if;
    end loop;
  end loop;
  seen := '{}';
  for item in select value from jsonb_array_elements(entries) loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'id') is distinct from 'string'
      or coalesce(item->>'date','') !~ '^\d{4}-\d{2}-\d{2}$'
      or jsonb_typeof(item->'recordedAt') is distinct from 'string'
      or jsonb_typeof(item->'amountMl') is distinct from 'number'
      or (item->>'amountMl')::numeric not between 0.001 and 100000
      or (item->>'amountMl')::numeric <> round((item->>'amountMl')::numeric,3)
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
