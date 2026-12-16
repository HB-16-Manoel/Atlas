begin;
set local lock_timeout = '5s';

create table public.goal_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (name = btrim(name) and length(name) between 1 and 60 and lower(name) <> 'uncategorized'),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  unique (id,user_id)
);
create unique index goal_categories_owner_name on public.goal_categories (user_id,lower(name));
create trigger goal_categories_metadata before update on public.goal_categories
  for each row execute function public.set_atlas_record_metadata();
alter table public.goal_categories enable row level security;
revoke all on public.goal_categories from public, anon, authenticated;
grant select, delete, insert(id,user_id,name), update(name) on public.goal_categories to authenticated;
create policy goal_categories_own on public.goal_categories for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

alter table public.goals
  add column horizon text check (horizon in ('short','medium','long')),
  add column category_id uuid,
  add constraint goals_owned_category foreign key (category_id,user_id)
    references public.goal_categories(id,user_id) on delete set null (category_id);
create index goals_category_owner on public.goals(category_id,user_id);
commit;
