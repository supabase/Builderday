-- The desk made smaller and faster (2026-12-01).
--   * pick: the Supabase team's global 1st, 2nd and 3rd, one row per place (was one row per event). The site shows
--     them only once an admin publishes them (events.picks_shown_at).
--   * reminders: Remind me is gone; no emails go out for it.
--   * desk_counts(ev): per place, how many are on the list, signed in, checked in and with an editor connected, in
--     one call instead of one count per place and state.

-- ---------------------------------------------------------------- the global 1st to 3rd
alter table public.pick add column place smallint not null default 1 check (place between 1 and 3);
alter table public.pick drop constraint pick_pkey;
alter table public.pick add primary key (event, place);
alter table public.pick add constraint pick_entry_once unique (event, entry);
grant select (place) on public.pick to anon, authenticated;
alter table public.events add column picks_shown_at timestamptz;
-- a winner entered before this change was already on the site
update public.events e set picks_shown_at = p.at from public.pick p where p.event = e.id;

-- ---------------------------------------------------------------- Remind me
drop table if exists public.reminders;

-- ---------------------------------------------------------------- the desk's counts
create or replace function public.desk_counts(ev text)
returns table (city text, listed bigint, signed_in bigint, in_room bigint, editors bigint)
language sql stable
set search_path = public
as $$
  select p.city,
         count(*),
         count(*) filter (where pe.auth_user is not null),
         count(*) filter (where p.checked_in_at is not null),
         count(*) filter (where p.editor_seen_at is not null)
  from public.passes p
  join public.people pe on pe.id = p.person
  where p.event = ev
  group by p.city;
$$;
revoke all on function public.desk_counts(text) from public, anon, authenticated;
grant execute on function public.desk_counts(text) to service_role;
