-- Deleted entries are kept (owner, 2026-12-08: "hosts can restore as well"). A builder who deletes their entry loses it
-- from the ranking with its votes, as before, but the entry, its votes, reactions, check and scores are kept here first,
-- so a host can put it all back if the delete was a mistake. Nothing that reads entries changes: the entry row itself
-- is still deleted.
--
-- delete_entry_kept(entry, by): keep, then delete, in one go.
-- restore_entry(id): put it back with the same id, number and votes; refused when the builder has an entry in that event
--   again (they must delete that one first). A slug taken since gets a number after it.

create table public.deleted_entries (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  event text not null,
  city text not null,
  owner uuid,
  name text not null,
  no bigint,
  votes_n int not null default 0,
  entry jsonb not null,
  votes jsonb not null default '[]',
  reactions jsonb not null default '[]',
  checks jsonb,
  scores jsonb not null default '[]',
  deleted_at timestamptz not null default now(),
  deleted_by uuid,
  restored_at timestamptz,
  restored_by uuid
);
create index deleted_entries_city on public.deleted_entries (city, deleted_at desc);
alter table public.deleted_entries enable row level security;
-- the server alone reads and writes it (no policies: anon and authenticated see nothing)
revoke all on public.deleted_entries from anon, authenticated;
grant all on public.deleted_entries to service_role;

create or replace function public.delete_entry_kept(entry_id uuid, by_person uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  e public.entries;
  kept uuid;
begin
  select * into e from public.entries where id = entry_id for update;
  if not found then return null; end if;
  insert into public.deleted_entries (entry_id, event, city, owner, name, no, votes_n, entry, votes, reactions, checks, scores, deleted_by)
  values (
    e.id, e.event, e.city, e.owner, e.name, e.no,
    coalesce((select t.votes from public.tally t where t.entry = e.id), 0),   -- the total the ranking shows
    to_jsonb(e),
    coalesce((select jsonb_agg(to_jsonb(v)) from public.votes v where v.entry = e.id), '[]'),
    coalesce((select jsonb_agg(to_jsonb(r)) from public.reactions r where r.entry = e.id), '[]'),
    (select to_jsonb(c) from public.entry_checks c where c.entry = e.id),
    coalesce((select jsonb_agg(to_jsonb(s)) from public.scores s where s.entry = e.id), '[]'),
    by_person
  ) returning id into kept;
  delete from public.entries where id = e.id;
  return kept;
end $$;

create or replace function public.restore_entry(kept_id uuid, by_person uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k public.deleted_entries;
  e public.entries;
  base text;
  held timestamptz;
  n int := 2;
begin
  select * into k from public.deleted_entries where id = kept_id for update;
  if not found then raise exception 'not kept' using errcode = 'P0002'; end if;
  if k.restored_at is not null then raise exception 'already restored' using errcode = 'P0001'; end if;
  if exists (select 1 from public.entries x where x.owner = k.owner and x.event = k.event) then
    raise exception 'builder has an entry' using errcode = 'P0001';
  end if;
  e := jsonb_populate_record(null::public.entries, k.entry);
  base := e.slug;
  while exists (select 1 from public.entries x where x.city = e.city and x.slug = e.slug) loop
    e.slug := base || '-' || n; n := n + 1;
  end loop;
  -- votes are refused on a held entry: in first, then the hold as it was
  held := e.held_at; e.held_at := null;
  insert into public.entries overriding system value select (e).*;
  insert into public.votes overriding system value select * from jsonb_populate_recordset(null::public.votes, k.votes);
  if held is not null then update public.entries set held_at = held where id = e.id; end if;
  insert into public.reactions select * from jsonb_populate_recordset(null::public.reactions, k.reactions);
  if k.checks is not null then insert into public.entry_checks select * from jsonb_populate_record(null::public.entry_checks, k.checks); end if;
  insert into public.scores select * from jsonb_populate_recordset(null::public.scores, k.scores);
  update public.deleted_entries set restored_at = now(), restored_by = by_person where id = kept_id;
  return e.id;
end $$;

revoke execute on function public.delete_entry_kept(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.restore_entry(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_entry_kept(uuid, uuid) to service_role;
grant execute on function public.restore_entry(uuid, uuid) to service_role;
