-- Mothership 共用專案: run this once in Supabase → SQL Editor → New query → Run (after schema.sql).
-- Safe to run again (e.g. after an update).
--
-- Everyone keeps their own boards in user_docs. A shared project is a board that several accounts on this
-- Supabase see and edit together: its board and list documents live in project_docs, in the same format as
-- user_docs. Who is in which project, and with which role, is in project_members:
--   owner  - edits, invites, changes roles, removes members, deletes the project
--   member - edits the board, lists and cards
--   viewer - only reads
-- People join with an invite link (project_invites, only the code's hash is stored). Once joined, the
-- project stays in their board list; the link is not needed again.

-- Display names for people who share a project (the e-mail address is never shown to others).
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 40),
  color text not null default '#007aff' check (length(color) <= 20),
  updated_at timestamptz not null default now()
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null default '' check (length(name) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'member', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists project_members_user_idx on public.project_members (user_id);

create table if not exists public.project_docs (
  project_id uuid not null references public.projects (id) on delete cascade,
  doc_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (project_id, doc_id)
);

create table if not exists public.project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  code_hash text not null unique,
  role text not null check (role in ('member', 'viewer')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses integer not null default 0,
  revoked boolean not null default false
);
create index if not exists project_invites_project_idx on public.project_invites (project_id);

-- Role of the signed-in user in a project (null when not a member). Security definer, so policies on
-- project_members can use it without looking themselves up again.
create or replace function public.project_role(p_project uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.project_members where project_id = p_project and user_id = auth.uid();
$$;

-- Whether the signed-in user shares at least one project with another user.
create or replace function public.shares_project_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_members a
    join public.project_members b on b.project_id = a.project_id
    where a.user_id = auth.uid() and b.user_id = p_user
  );
$$;

revoke all on function public.project_role(uuid) from public;
revoke all on function public.shares_project_with(uuid) from public;
grant execute on function public.project_role(uuid) to authenticated;
grant execute on function public.shares_project_with(uuid) to authenticated;

-- Table access for signed-in users; row level security below decides which rows.
grant select, insert, update on public.profiles to authenticated;
grant select, delete on public.projects to authenticated;
grant update (name) on public.projects to authenticated;
grant select, delete on public.project_members to authenticated;
grant update (role) on public.project_members to authenticated;
grant select, insert, update, delete on public.project_docs to authenticated;
grant select, delete on public.project_invites to authenticated;
grant update (revoked) on public.project_invites to authenticated;

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_docs enable row level security;
alter table public.project_invites enable row level security;

drop policy if exists "read profiles" on public.profiles;
drop policy if exists "insert own profile" on public.profiles;
drop policy if exists "update own profile" on public.profiles;
create policy "read profiles" on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.shares_project_with(user_id));
create policy "insert own profile" on public.profiles
  for insert to authenticated with check (user_id = auth.uid());
create policy "update own profile" on public.profiles
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Projects are created with create_project() below.
drop policy if exists "read my projects" on public.projects;
drop policy if exists "owners rename" on public.projects;
drop policy if exists "owners delete" on public.projects;
create policy "read my projects" on public.projects
  for select to authenticated using (public.project_role(id) is not null);
create policy "owners rename" on public.projects
  for update to authenticated using (public.project_role(id) = 'owner') with check (public.project_role(id) = 'owner');
create policy "owners delete" on public.projects
  for delete to authenticated using (public.project_role(id) = 'owner');

-- Members are added with create_project() and join_project() below.
drop policy if exists "read co-members" on public.project_members;
drop policy if exists "owners change roles" on public.project_members;
drop policy if exists "owners remove, anyone leaves" on public.project_members;
create policy "read co-members" on public.project_members
  for select to authenticated using (public.project_role(project_id) is not null);
create policy "owners change roles" on public.project_members
  for update to authenticated
  using (public.project_role(project_id) = 'owner') with check (public.project_role(project_id) = 'owner');
create policy "owners remove, anyone leaves" on public.project_members
  for delete to authenticated using (user_id = auth.uid() or public.project_role(project_id) = 'owner');

drop policy if exists "members read docs" on public.project_docs;
drop policy if exists "editors insert docs" on public.project_docs;
drop policy if exists "editors update docs" on public.project_docs;
drop policy if exists "editors delete docs" on public.project_docs;
create policy "members read docs" on public.project_docs
  for select to authenticated using (public.project_role(project_id) is not null);
create policy "editors insert docs" on public.project_docs
  for insert to authenticated with check (public.project_role(project_id) in ('owner', 'member'));
create policy "editors update docs" on public.project_docs
  for update to authenticated
  using (public.project_role(project_id) in ('owner', 'member'))
  with check (public.project_role(project_id) in ('owner', 'member'));
create policy "editors delete docs" on public.project_docs
  for delete to authenticated using (public.project_role(project_id) in ('owner', 'member'));

-- Invites are created with create_invite() below, which returns the code once.
drop policy if exists "owners read invites" on public.project_invites;
drop policy if exists "owners revoke invites" on public.project_invites;
drop policy if exists "owners delete invites" on public.project_invites;
create policy "owners read invites" on public.project_invites
  for select to authenticated using (public.project_role(project_id) = 'owner');
create policy "owners revoke invites" on public.project_invites
  for update to authenticated
  using (public.project_role(project_id) = 'owner') with check (public.project_role(project_id) = 'owner');
create policy "owners delete invites" on public.project_invites
  for delete to authenticated using (public.project_role(project_id) = 'owner');

-- Same rule as user_docs (schema.sql): a save must carry a newer revision than the stored one.
drop trigger if exists project_docs_newer_only on public.project_docs;
create trigger project_docs_newer_only
  before update on public.project_docs
  for each row execute function public.user_docs_newer_only();

-- A project always keeps at least one owner (except while the whole project is being deleted).
create or replace function public.project_keeps_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role = 'owner'
     and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from public.projects where id = old.project_id)
     and not exists (
       select 1 from public.project_members
       where project_id = old.project_id and role = 'owner' and user_id <> old.user_id
     ) then
    raise exception 'a project needs at least one owner' using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists project_keeps_owner on public.project_members;
create trigger project_keeps_owner
  before update or delete on public.project_members
  for each row execute function public.project_keeps_owner();

-- Fills in a display name (the part of the e-mail address before @) the first time someone shares.
create or replace function public.ensure_profile()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  insert into public.profiles (user_id, display_name)
  select u.id, left(split_part(coalesce(u.email, ''), '@', 1), 40) from auth.users u where u.id = auth.uid()
  on conflict (user_id) do nothing;
end;
$$;

-- A new shared project with the caller as its owner. The app then writes the board into project_docs.
create or replace function public.create_project(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  pid uuid;
begin
  perform public.ensure_profile();
  insert into public.projects (name, created_by) values (left(coalesce(p_name, ''), 200), auth.uid()) returning id into pid;
  insert into public.project_members (project_id, user_id, role) values (pid, auth.uid(), 'owner');
  return pid;
end;
$$;

-- An invite link code, returned only this once (the table keeps its hash). Owners only.
create or replace function public.create_invite(p_project uuid, p_role text, p_days integer, p_max_uses integer default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  code text;
begin
  if public.project_role(p_project) is distinct from 'owner' then
    raise exception 'only owners can invite' using errcode = '42501';
  end if;
  if p_role not in ('member', 'viewer') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  code := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.project_invites (project_id, code_hash, role, created_by, expires_at, max_uses)
  values (
    p_project,
    encode(sha256(convert_to(code, 'UTF8')), 'hex'),
    p_role,
    auth.uid(),
    now() + make_interval(days => greatest(1, least(coalesce(p_days, 7), 90))),
    p_max_uses
  );
  return code;
end;
$$;

-- Joins the project an invite code is for. Someone already in the project keeps their role.
create or replace function public.join_project(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.project_invites;
  existing text;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select * into inv from public.project_invites
  where code_hash = encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex')
  for update;
  if inv.id is null or inv.revoked or inv.expires_at < now() or (inv.max_uses is not null and inv.uses >= inv.max_uses) then
    raise exception 'invite link is invalid or expired' using errcode = '28000';
  end if;
  perform public.ensure_profile();
  select role into existing from public.project_members where project_id = inv.project_id and user_id = auth.uid();
  if existing is null then
    insert into public.project_members (project_id, user_id, role) values (inv.project_id, auth.uid(), inv.role);
    update public.project_invites set uses = uses + 1 where id = inv.id;
  end if;
  return jsonb_build_object(
    'project_id', inv.project_id,
    'name', (select name from public.projects where id = inv.project_id),
    'role', coalesce(existing, inv.role),
    'already', existing is not null
  );
end;
$$;

revoke all on function public.ensure_profile() from public;
revoke all on function public.create_project(text) from public;
revoke all on function public.create_invite(uuid, text, integer, integer) from public;
revoke all on function public.join_project(text) from public;
grant execute on function public.ensure_profile() to authenticated;
grant execute on function public.create_project(text) to authenticated;
grant execute on function public.create_invite(uuid, text, integer, integer) to authenticated;
grant execute on function public.join_project(text) to authenticated;

-- Live updates: board changes for everyone in the project, and membership changes (joins, removals).
do $$
begin
  alter publication supabase_realtime add table public.project_docs;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.project_members;
exception when duplicate_object then null;
end $$;
