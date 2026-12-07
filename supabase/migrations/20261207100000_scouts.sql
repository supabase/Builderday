-- Scouts, and the votes per person (2026-12-07).
--
-- A scout is a few invited people in a place who vote on the city page like everyone, and whose votes count as the
-- event's scout weight (5 for Builder Day). Nobody sees who they are: the weight is on each vote, fixed at the press,
-- and only the server reads it. Removing a scout leaves what they gave, as for a judge.
--
-- The votes per person: every voter has the event's vote_budget in a place (10 for Builder Day; null: no limit), one
-- per project. Taking a vote back frees it.

alter table public.roles drop constraint roles_role_check;
alter table public.roles add constraint roles_role_check check (role in ('super', 'admin', 'host', 'judge', 'scout'));

alter table public.events add column if not exists scout_weight int not null default 5 check (scout_weight between 1 and 20);
alter table public.events add column if not exists vote_budget int check (vote_budget between 1 and 100);
update public.events set vote_budget = 10 where id in ('builder-day-2026', 'internal-2026');

-- the weight is not granted to signed-in people (their grant names its columns), so nobody can read it back
alter table public.votes add column if not exists weight int not null default 1 check (weight between 1 and 20);

create or replace function public.scout_role(who uuid, c text) returns public.roles
language sql stable security definer set search_path = '' as $$
  select r.* from public.roles r where r.person = who and r.role = 'scout' and r.event = public.event_of(c) and (r.city is null or r.city = c)
  order by (r.city is null) limit 1
$$;
revoke execute on function public.scout_role(uuid, text) from public, anon, authenticated;

create or replace function public.cast_vote(entry_id uuid, from_ip inet default null) returns public.tally
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally;
  used int;
begin
  if who is null then raise exception 'Sign in to vote.' using errcode = '28000'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null or e.hidden_at is not null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  select * into ev from public.events where id = c.event;
  if ev.decide = 'judges' then raise exception 'In % the judges decide; there is no public vote.', ev.short using errcode = 'P0001'; end if;
  if c.build_start is null then
    raise exception '%', 'Voting in ' || c.name || case when coalesce(ev.public_at, 0) = 0 then ' opens when building starts.'
      else ' opens ' || ev.public_at || ' minutes after building starts.' end using errcode = 'P0001';
  end if;
  if not public.voting_open(c) then
    raise exception '%', case when c.voting_paused then 'Voting is paused in ' || c.name || '.'
      else 'Voting in ' || c.name || ' has closed.' end using errcode = 'P0001';
  end if;
  if now() < public.public_from(c) then
    raise exception 'Voting in % opens at %.', c.name, public.local_hhmm(c, public.public_from(c)) using errcode = 'P0001';
  end if;
  if public.is_maker(who, e) then raise exception 'You can’t vote for your own project.' using errcode = 'P0001'; end if;
  if not ev.code_votes_open
     and (select p.signed_in_via from public.people p where p.id = who) is distinct from 'supabase'
     and not exists (select 1 from public.passes s where s.person = who and s.event = c.event) then
    raise exception 'Sign in with your Supabase account to vote.' using errcode = 'P0001';
  end if;
  -- the votes per person: one press at a time per person and place, so two quick presses cannot both take the last
  -- vote; a vote already on this project is no new vote, and a vote on an entry hidden since holds no place
  perform pg_advisory_xact_lock(hashtext('vote:' || who::text || ':' || c.id));
  if ev.vote_budget is not null and not exists (select 1 from public.votes v where v.entry = entry_id and v.person = who and v.kind = 'public') then
    select count(*) into used from public.votes v join public.entries x on x.id = v.entry
      where v.person = who and v.kind = 'public' and x.city = c.id and x.hidden_at is null and x.held_at is null;
    if used >= ev.vote_budget then
      raise exception 'You have used your % votes in %. Take one back to vote for this project.', ev.vote_budget, c.name using errcode = 'P0001';
    end if;
  end if;
  -- a scout's vote counts as the event's scout weight, fixed at the press
  insert into public.votes (entry, person, kind, n, ip, weight)
  values (entry_id, who, 'public', 1, from_ip, case when (public.scout_role(who, c.id)).id is not null then ev.scout_weight else 1 end)
  on conflict (entry, person) where kind = 'public' do nothing;
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.judge_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $$;


-- a public vote adds its weight; a judge's, the judge weight, as before
create or replace function public.tally_votes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  e uuid := coalesce(new.entry, old.entry);
  w int;
  d int;
  dj int;
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.entries where id = e) then return null; end if;
  w := case when coalesce(new.kind, old.kind) = 'judge' then coalesce(public.judge_weight_of(e), 1)
    else coalesce(new.weight, old.weight, 1) end;
  d := w * (coalesce(case when tg_op = 'DELETE' then 0 else new.n end, 0) - coalesce(case when tg_op = 'INSERT' then 0 else old.n end, 0));
  dj := case when coalesce(new.kind, old.kind) = 'judge' then d else 0 end;
  if d = 0 then return null; end if;
  update public.tally t set
    votes = t.votes + d,
    judge_votes = t.judge_votes + dj,
    reached_at = case when d > 0 then now()
      else coalesce((select max(v.created_at) from public.votes v where v.entry = e and v.n > 0), t.reached_at) end
  where t.entry = e;
  return null;
end $$;
