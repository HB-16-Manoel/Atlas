create table public.quick_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) <= 4000),
  revision bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index quick_notes_owner_recent on public.quick_notes (user_id, updated_at desc, id);
alter table public.quick_notes enable row level security;
revoke all on public.quick_notes from public, anon, authenticated;
grant select, delete on public.quick_notes to authenticated;
grant insert (id, user_id, body), update (body) on public.quick_notes to authenticated;

create policy quick_notes_select_own on public.quick_notes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy quick_notes_insert_own on public.quick_notes for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy quick_notes_update_own on public.quick_notes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy quick_notes_delete_own on public.quick_notes for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger quick_notes_metadata before update on public.quick_notes
  for each row execute function public.set_atlas_record_metadata();
