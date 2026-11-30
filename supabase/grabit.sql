-- Mothership × Grabit: run this once in Supabase → SQL Editor → New query → Run (after schema.sql). Safe to run again.
--
-- Each person connects their own Grabit account (設定 › 連接 › Grabit) with a read-only key they made in
-- Grabit (個人設定 › 外部連線金鑰). The key acts with that person's Grabit permissions, so on a shared
-- project everyone opens attachments with their own key: someone without access to a file's LINE group
-- in Grabit can't open it, even if the file is attached to a card they can see.
-- Cards only keep { fileId, name }; the files stay in Grabit.

create table if not exists public.grabit_connections (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https://'),
  token text not null check (token like 'gbt_%'),
  account text,
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.grabit_connections to authenticated;
alter table public.grabit_connections enable row level security;

drop policy if exists "read own grabit" on public.grabit_connections;
drop policy if exists "insert own grabit" on public.grabit_connections;
drop policy if exists "update own grabit" on public.grabit_connections;
drop policy if exists "delete own grabit" on public.grabit_connections;

create policy "read own grabit" on public.grabit_connections
  for select to authenticated using (auth.uid() = user_id);
create policy "insert own grabit" on public.grabit_connections
  for insert to authenticated with check (auth.uid() = user_id);
create policy "update own grabit" on public.grabit_connections
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own grabit" on public.grabit_connections
  for delete to authenticated using (auth.uid() = user_id);
