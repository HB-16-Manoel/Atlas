alter table public.quick_notes add column pinned_at timestamptz;
grant insert (pinned_at), update (pinned_at) on public.quick_notes to authenticated;

create function public.set_quick_note_metadata()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.pinned_at is not null then
      new.pinned_at = statement_timestamp();
    end if;
  else
    new.revision = old.revision + 1;
    if new.body is distinct from old.body then
      new.updated_at = statement_timestamp();
    end if;
    if new.pinned_at is not null and new.pinned_at is distinct from old.pinned_at then
      new.pinned_at = statement_timestamp();
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.set_quick_note_metadata() from public, anon, authenticated;
create or replace trigger quick_notes_metadata before insert or update on public.quick_notes
  for each row execute function public.set_quick_note_metadata();
