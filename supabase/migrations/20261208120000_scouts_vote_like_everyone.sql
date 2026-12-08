-- Scouts vote like everyone (owner, 2026-12-07; agreed in the Dec 3 call: "the voting works the same internally. We
-- flag certain people that their voting gives 5 points"). Where votes and scouts decide together (decide = 'both',
-- Builder Day), a scout presses the same Vote key as anyone: one vote per project, the same votes per person in a place
-- (vote_budget, 10), from the start. The database sees the scout's role and keeps the vote as a scout's, so the tally
-- counts it at the event's scout weight (5). Nothing on the page tells a scout apart.
--
-- 1. cast_vote keeps a scout's vote as kind 'scout' (n = 1); the budget counts both kinds; one vote per project of
--    either kind.
-- 2. take_back_vote takes back either kind.
-- 3. scout_vote (several votes on one project) is refused where votes and scouts decide together; an event where scouts
--    decide alone keeps it.
-- 4. Scouts vote from the start in the three events that use this format.
-- 5. The scout votes already given there (test runs only) become one per project.

-- 5: one row per scout and project, for each that had a positive count
create temporary table scout_kept on commit drop as
  select v.entry, v.person, min(v.created_at) as created_at from public.votes v
    join public.entries e on e.id = v.entry join public.events ev on ev.id = e.event
  where v.kind = 'scout' and ev.decide = 'both'
  group by v.entry, v.person having sum(v.n) > 0;
delete from public.votes v using public.entries e, public.events ev
  where v.entry = e.id and ev.id = e.event and v.kind = 'scout' and ev.decide = 'both';
alter table public.votes disable trigger votes_not_held;
insert into public.votes (entry, person, kind, n, created_at) select entry, person, 'scout', 1, created_at from scout_kept;
alter table public.votes enable trigger votes_not_held;

create or replace function public.cast_vote(entry_id uuid, from_ip inet default null) returns public.tally
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally; r public.roles;
  used int; k text := 'public';
begin
  if who is null then raise exception 'Sign in to vote.' using errcode = '28000'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null or e.hidden_at is not null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  select * into ev from public.events where id = c.event;
  if ev.decide = 'scouts' then raise exception 'In % the scouts decide; there is no public vote.', ev.short using errcode = 'P0001'; end if;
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
  -- a scout of this place, where votes and scouts decide together: the same key, kept as a scout's vote
  if ev.decide = 'both' then
    r := public.scout_role(who, e.city);
    if r.id is not null and now() >= public.scout_from(c) then k := 'scout'; end if;
  end if;
  -- one press at a time per person and place: two quick presses cannot both take the last vote, nor put two votes on
  -- one project
  perform pg_advisory_xact_lock(hashtext('vote:' || who::text || ':' || c.id));
  -- a vote already on this project, of either kind, is no new vote
  if exists (select 1 from public.votes v where v.entry = entry_id and v.person = who and v.kind in ('public', 'scout') and v.n > 0) then
    select * into t from public.tally where tally.entry = entry_id;
    if public.counts_hidden(c.id) then t.votes := null; t.scout_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
    return t;
  end if;
  -- the votes per person in a place: both kinds count
  if ev.vote_budget is not null then
    select count(*) into used from public.votes v join public.entries x on x.id = v.entry
      where v.person = who and v.kind in ('public', 'scout') and v.n > 0 and x.city = c.id and x.hidden_at is null and x.held_at is null;
    if used >= ev.vote_budget then
      raise exception 'You have used your % votes in %. Take one back to vote for this project.', ev.vote_budget, c.name using errcode = 'P0001';
    end if;
  end if;
  insert into public.votes (entry, person, kind, n, ip) values (entry_id, who, k, 1, from_ip)
  on conflict (entry, person) where kind = 'public' do nothing;
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.scout_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $$;

create or replace function public.take_back_vote(entry_id uuid) returns public.tally
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally;
begin
  if who is null then raise exception 'Sign in to vote.' using errcode = '28000'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  select * into ev from public.events where id = c.event;
  if not public.voting_open(c) then raise exception 'Voting in % has closed.', c.name using errcode = 'P0001'; end if;
  -- the Vote key's own vote, of either kind (a scout's in an event where scouts decide alone is taken back by scout_vote)
  delete from public.votes where votes.entry = entry_id and person = who
    and (kind = 'public' or (kind = 'scout' and ev.decide = 'both'));
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.scout_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $$;

-- several scout votes on one project: only where scouts decide alone
CREATE OR REPLACE FUNCTION public.scout_vote(entry_id uuid, delta integer)
 RETURNS tally
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally; r public.roles;
  used int; here int;
begin
  if who is null then raise exception 'Sign in to vote.' using errcode = '28000'; end if;
  if delta = 0 or abs(delta) > 50 then raise exception 'A press moves between 1 and 50 votes.' using errcode = '22023'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null or e.hidden_at is not null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  select * into ev from public.events where id = c.event;
  if ev.decide = 'both' then raise exception 'Scouts vote with the Vote key, one vote per project, like everyone.' using errcode = 'P0001'; end if;
  r := public.scout_role(who, e.city);
  if r.id is null then raise exception 'Only a scout for % can do that.', c.name using errcode = '42501'; end if;
  if ev.decide = 'votes' then raise exception 'In % the votes decide; scouts do not vote.', ev.short using errcode = 'P0001'; end if;
  if ev.scouting = 'scores' then raise exception 'In % scouts score each project instead.', ev.short using errcode = 'P0001'; end if;
  if c.build_start is null then
    raise exception '%', 'Scouts in ' || c.name || case when coalesce(ev.scout_at, ev.public_at, 0) = 0 then ' vote once building starts.'
      else ' vote from ' || coalesce(ev.scout_at, ev.public_at) || ' minutes after building starts.' end using errcode = 'P0001';
  end if;
  if not public.voting_open(c) then raise exception 'Voting in % has closed.', c.name using errcode = 'P0001'; end if;
  if now() < public.scout_from(c) then
    raise exception 'Scouts in % vote from %.', c.name, public.local_hhmm(c, public.scout_from(c)) using errcode = 'P0001';
  end if;
  if public.is_maker(who, e) then raise exception 'You can’t vote for your own project.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('scout:' || who::text));
  select coalesce(sum(v.n), 0) into used from public.votes v join public.entries x on x.id = v.entry
    where v.person = who and v.kind = 'scout' and x.event = e.event and (r.city is null or x.city = r.city);
  select coalesce(sum(n), 0) into here from public.votes where person = who and kind = 'scout' and votes.entry = entry_id;
  if used + delta > r.budget then raise exception 'You have % of your % votes left.', r.budget - used, r.budget using errcode = 'P0001'; end if;
  if here + delta < 0 then raise exception 'You have % on this project.', here using errcode = 'P0001'; end if;
  insert into public.votes (entry, person, kind, n) values (entry_id, who, 'scout', delta);
  select * into t from public.tally where tally.entry = entry_id;
  return t;
end $function$
;

update public.events set scout_at = 0 where id in ('builder-day-2026', 'internal-2026', 'test-2026');
