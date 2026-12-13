-- Dua Vault: run this once in your Supabase project (SQL Editor → New query → Run).
-- Each signed-in person can only see and change their own duas (row level security).

create table if not exists public.duas (
  user_id    uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  id         text   not null check (char_length(id) between 1 and 64),
  arabic     text   not null default '' check (char_length(arabic)   <= 4000),
  translit   text   not null default '' check (char_length(translit) <= 4000),
  english    text   not null default '' check (char_length(english)  <= 4000),
  tags       text[] not null default '{}' check (cardinality(tags) <= 6),
  note       text   not null default '' check (char_length(note)     <= 2000),
  link       text   not null default '' check (link = '' or link like 'https://%'),
  thumb      text   not null default '' check (thumb = '' or (thumb like 'data:image/jpeg;base64,%' and char_length(thumb) <= 60000)),
  added      bigint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.duas enable row level security;

drop policy if exists "Read own duas"   on public.duas;
drop policy if exists "Add own duas"    on public.duas;
drop policy if exists "Update own duas" on public.duas;
drop policy if exists "Delete own duas" on public.duas;

create policy "Read own duas"   on public.duas for select to authenticated using ((select auth.uid()) = user_id);
create policy "Add own duas"    on public.duas for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own duas" on public.duas for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own duas" on public.duas for delete to authenticated using ((select auth.uid()) = user_id);

-- Anonymous visitors get nothing.
revoke all on public.duas from anon;
grant select, insert, update, delete on public.duas to authenticated;
