-- Two decisions that belong to the hosts, not the count.
--
-- 1. A new entry waits until it has been checked. entries.held_at is set when an entry is made and cleared by the
--    server once its first check comes back clear, or once a host clears it. While it is set the entry is not public:
--    no page, no ranking, no vote. A host may also hold any entry by hand (entry_checks.review = 'held').
--    Entries made before this migration stay shown.
--
-- 2. Votes pick a city's top 3; the hosts set their order. entries.final_rank is 1, 2 or 3, given by a host once the
--    city's voting has closed, to the three with the most votes. Until it is set the top 3 stand in vote order.

alter table public.entries add column if not exists held_at timestamptz;
alter table public.entries alter column held_at set default now();
create index if not exists entries_held on public.entries (city) where held_at is not null;

alter table public.entries add column if not exists final_rank int check (final_rank is null or final_rank between 1 and 3);
create unique index entries_final_rank on public.entries (city, final_rank) where final_rank is not null;

alter table public.entry_checks drop constraint if exists entry_checks_review_check;
alter table public.entry_checks add constraint entry_checks_review_check check (review in ('cleared', 'removed', 'held'));

-- a held entry takes no votes (the server already refuses one it cannot see; this is the net)
create or replace function public.vote_not_held() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.entries e where e.id = new.entry and e.held_at is not null) then
    raise exception 'entry held' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists votes_not_held on public.votes;
create trigger votes_not_held before insert on public.votes for each row execute function public.vote_not_held();

-- the public read of entries leaves held ones out too (their maker and the place's hosts still see them)
drop policy if exists entries_read on public.entries;
create policy entries_read on public.entries for select
  using ((hidden_at is null and held_at is null) or owner = public.me() or public.is_host(city));
