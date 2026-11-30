-- Mothership × company calendar (read-only): run this once in Supabase → SQL Editor → New query → Run
-- (after schema.sql). Safe to run again.
--
-- For company calendars Mothership's cloud can't reach (e.g. an Exchange server inside the company network),
-- the person's iPhone sends the events instead: a Shortcuts automation reads the next weeks from the phone's
-- calendar a few times a day and posts them to company_calendar_push() with a private connection code that
-- Mothership generates (設定 › 擴充分頁 › 公司行事曆). Each push replaces that person's whole snapshot, so
-- events deleted or moved at work disappear here too. Nothing is ever written back to the company calendar.

create table if not exists public.company_calendar_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key text not null unique check (length(key) >= 24),
  created_at timestamptz not null default now()
);

create table if not exists public.company_calendar (
  user_id uuid primary key references auth.users (id) on delete cascade,
  events jsonb not null default '[]'::jsonb,
  received_at timestamptz not null default now()
);

grant select, insert, update, delete on public.company_calendar_keys to authenticated;
grant select, delete on public.company_calendar to authenticated;

alter table public.company_calendar_keys enable row level security;
alter table public.company_calendar enable row level security;

drop policy if exists "read own key" on public.company_calendar_keys;
drop policy if exists "insert own key" on public.company_calendar_keys;
drop policy if exists "update own key" on public.company_calendar_keys;
drop policy if exists "delete own key" on public.company_calendar_keys;
drop policy if exists "read own events" on public.company_calendar;
drop policy if exists "delete own events" on public.company_calendar;

create policy "read own key" on public.company_calendar_keys
  for select to authenticated using (auth.uid() = user_id);
create policy "insert own key" on public.company_calendar_keys
  for insert to authenticated with check (auth.uid() = user_id);
create policy "update own key" on public.company_calendar_keys
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own key" on public.company_calendar_keys
  for delete to authenticated using (auth.uid() = user_id);

-- Nobody writes events directly; only company_calendar_push() below does.
create policy "read own events" on public.company_calendar
  for select to authenticated using (auth.uid() = user_id);
create policy "delete own events" on public.company_calendar
  for delete to authenticated using (auth.uid() = user_id);

-- p_events: a JSON array of { title, start, end, allDay, location }, or that array as a JSON string
-- (some Shortcuts setups send it as text). Only those five fields are kept.
create or replace function public.company_calendar_push(p_key text, p_events jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  evs jsonb := p_events;
  kept jsonb;
begin
  select user_id into owner from public.company_calendar_keys where key = p_key;
  if owner is null then
    raise exception 'invalid connection code' using errcode = '28000';
  end if;
  if jsonb_typeof(evs) = 'string' then
    evs := (evs #>> '{}')::jsonb;
  end if;
  if jsonb_typeof(evs) = 'object' and evs ? 'events' then
    evs := evs -> 'events';
  end if;
  if evs is null or jsonb_typeof(evs) <> 'array' then
    raise exception 'events must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(evs) > 1000 or octet_length(evs::text) > 512000 then
    raise exception 'too many events' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'title', left(coalesce(e ->> 'title', ''), 300),
      'start', left(coalesce(e ->> 'start', ''), 40),
      'end', left(coalesce(e ->> 'end', ''), 40),
      'allDay', coalesce(e ->> 'allDay', 'false'),
      'location', left(coalesce(e ->> 'location', ''), 300))), '[]'::jsonb)
    into kept
    from jsonb_array_elements(evs) e
    where jsonb_typeof(e) = 'object';
  insert into public.company_calendar (user_id, events, received_at) values (owner, kept, now())
    on conflict (user_id) do update set events = excluded.events, received_at = excluded.received_at;
  return jsonb_build_object('ok', true, 'count', jsonb_array_length(kept));
end;
$$;

revoke all on function public.company_calendar_push(text, jsonb) from public;
grant execute on function public.company_calendar_push(text, jsonb) to anon, authenticated;
