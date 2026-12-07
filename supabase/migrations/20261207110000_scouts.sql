-- Judges are called scouts, in the database too (owner, 2026-12-07: "judge naming also change to scout ... everywhere in
-- code"). Nothing changes in what a scout may do: the same budget, weight and minute as a judge had. Values, columns,
-- constraints, an index and the functions are renamed; the functions whose bodies named the old words are written again
-- with the new ones (their grants stay, a rename keeps them). The policies follow the renamed columns and functions.

-- the role and the kind of vote
alter table public.roles drop constraint roles_role_check;
update public.roles set role = 'scout' where role = 'judge';
alter table public.roles add constraint roles_role_check check (role in ('super', 'admin', 'host', 'scout'));

alter table public.votes drop constraint votes_kind_check, drop constraint votes_check;
alter table public.votes disable trigger user;
update public.votes set kind = 'scout' where kind = 'judge';
alter table public.votes enable trigger user;
alter table public.votes add constraint votes_kind_check check (kind in ('public', 'scout')), add constraint votes_check check (kind = 'scout' or n = 1);

-- the event's format
alter table public.events drop constraint events_decide_check, drop constraint events_final_by_check, drop constraint events_scores_alone;
update public.events set decide = 'scouts' where decide = 'judges';
update public.events set final_by = 'scouts' where final_by = 'judges';
alter table public.events rename column judge_budget to scout_budget;
alter table public.events rename column judge_weight to scout_weight;
alter table public.events rename column judge_at to scout_at;
alter table public.events rename column judging to scouting;
alter table public.events rename constraint events_judge_budget_check to events_scout_budget_check;
alter table public.events rename constraint events_judge_weight_check to events_scout_weight_check;
alter table public.events rename constraint events_judge_at_check to events_scout_at_check;
alter table public.events rename constraint events_judging_check to events_scouting_check;
alter table public.events
  add constraint events_decide_check check (decide in ('votes', 'scouts', 'both', 'apart')),
  add constraint events_final_by_check check (final_by in ('pickers', 'scouts')),
  add constraint events_scores_alone check (scouting = 'budget' or decide in ('scouts', 'apart'));

-- the tally and the scores
alter table public.tally rename column judge_votes to scout_votes;
alter table public.scores rename column judge to scout;
alter table public.scores rename constraint scores_judge_fkey to scores_scout_fkey;
alter index public.scores_judge rename to scores_scout;

-- the functions: renamed, then written again where their bodies named the old words
alter function public.is_judge(text) rename to is_scout;
alter function public.judge_role(uuid, text) rename to scout_role;
alter function public.judge_from(public.cities) rename to scout_from;
alter function public.judge_weight_of(uuid) rename to scout_weight_of;
alter function public.judge_score(uuid, text, int) rename to scout_score;
alter function public.judge_vote(uuid, int) rename to scout_vote;
alter function public.my_judging(text) rename to my_scouting;

CREATE OR REPLACE FUNCTION public.cast_vote(entry_id uuid, from_ip inet DEFAULT NULL::inet)
 RETURNS tally
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  -- one press at a time per person and place, so two quick presses cannot both take the last vote; a vote already on
  -- this project is no new vote
  if ev.vote_budget is not null and not exists (select 1 from public.votes v where v.entry = entry_id and v.person = who and v.kind = 'public') then
    perform pg_advisory_xact_lock(hashtext('vote:' || who::text || ':' || c.id));
    select count(*) into used from public.votes v join public.entries x on x.id = v.entry
      where v.person = who and v.kind = 'public' and x.city = c.id and x.hidden_at is null and x.held_at is null;
    if used >= ev.vote_budget then
      raise exception 'You have used your % votes in %. Take one back to vote for this project.', ev.vote_budget, c.name using errcode = 'P0001';
    end if;
  end if;
  insert into public.votes (entry, person, kind, n, ip) values (entry_id, who, 'public', 1, from_ip)
  on conflict (entry, person) where kind = 'public' do nothing;
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.scout_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $function$
;

CREATE OR REPLACE FUNCTION public.is_scout(c text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.roles r join public.people p on p.id = r.person
    where p.auth_user = auth.uid() and r.role = 'scout' and r.event = public.event_of(c) and (r.city is null or r.city = c))
$function$
;

CREATE OR REPLACE FUNCTION public.scout_from(c cities)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when c.build_start is null then null
    else c.build_start + make_interval(mins => coalesce((select coalesce(ev.scout_at, ev.public_at) from public.events ev where ev.id = c.event), 0)) end
$function$
;

CREATE OR REPLACE FUNCTION public.scout_role(who uuid, c text)
 RETURNS roles
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select r.* from public.roles r where r.person = who and r.role = 'scout' and r.event = public.event_of(c) and (r.city is null or r.city = c)
  order by (r.city is null), r.budget desc limit 1
$function$
;

CREATE OR REPLACE FUNCTION public.scout_score(entry_id uuid, crit text, val integer)
 RETURNS tally
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally; r public.roles;
begin
  if who is null then raise exception 'Sign in to scout.' using errcode = '28000'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null or e.hidden_at is not null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  select * into ev from public.events where id = c.event;
  r := public.scout_role(who, e.city);
  if r.id is null then raise exception 'Only a scout for % can do that.', c.name using errcode = '42501'; end if;
  if ev.scouting <> 'scores' then raise exception 'In % scouts vote instead of scoring.', ev.short using errcode = 'P0001'; end if;
  if not exists (select 1 from jsonb_array_elements(ev.criteria) x where x->>'id' = crit) then raise exception 'That is not one of the criteria.' using errcode = '22023'; end if;
  if val is not null and val not between 1 and 5 then raise exception 'A score is 1 to 5.' using errcode = '22023'; end if;
  if c.build_start is null or now() >= c.vote_end then raise exception 'Scouting in % is not open.', c.name using errcode = 'P0001'; end if;
  if public.is_maker(who, e) then raise exception 'You can’t scout your own project.' using errcode = 'P0001'; end if;
  if val is null then delete from public.scores where entry = entry_id and scout = who and criterion = crit;
  else insert into public.scores (entry, scout, criterion, score) values (entry_id, who, crit, val)
    on conflict (entry, scout, criterion) do update set score = excluded.score, at = now(); end if;
  select * into t from public.tally where tally.entry = entry_id;
  return t;
end $function$
;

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

CREATE OR REPLACE FUNCTION public.scout_weight_of(entry_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select ev.scout_weight from public.entries e join public.events ev on ev.id = e.event where e.id = entry_id), 1)
$function$
;

CREATE OR REPLACE FUNCTION public.my_scouting(c text)
 RETURNS TABLE(budget integer, used integer, per jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.roles; ev text := public.event_of(c);
begin
  r := public.scout_role(public.me(), c);
  if r.id is null then return; end if;
  return query
  with mine as (select v.entry, sum(v.n)::int as n from public.votes v join public.entries x on x.id = v.entry
    where v.person = public.me() and v.kind = 'scout' and x.event = ev and (r.city is null or x.city = r.city) group by v.entry)
  select r.budget, coalesce((select sum(n) from mine), 0)::int,
    coalesce((select jsonb_object_agg(e.no::text, m.n) from mine m join public.entries e on e.id = m.entry where e.city = c and m.n > 0), '{}');
end $function$
;

CREATE OR REPLACE FUNCTION public.take_back_vote(entry_id uuid)
 RETURNS tally
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  who uuid := public.me();
  e public.entries; c public.cities; t public.tally;
begin
  if who is null then raise exception 'Sign in to vote.' using errcode = '28000'; end if;
  select * into e from public.entries where id = entry_id;
  if e.id is null then raise exception 'That project is not in the list.' using errcode = 'P0002'; end if;
  select * into c from public.cities where id = e.city;
  if not public.voting_open(c) then raise exception 'Voting in % has closed.', c.name using errcode = 'P0001'; end if;
  delete from public.votes where votes.entry = entry_id and person = who and kind = 'public';
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.scout_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $function$
;

CREATE OR REPLACE FUNCTION public.tally_scores()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare e uuid := coalesce(new.entry, old.entry);
begin
  if not exists (select 1 from public.entries where id = e) then return null; end if;
  /* the row first, so two scouts saving at once count each other: the update below then reads after the other one */
  perform 1 from public.tally where entry = e for update;
  update public.tally t set
    score_sum = coalesce((select sum(s.score) from public.scores s where s.entry = e), 0),
    score_n = (select count(distinct s.scout) from public.scores s where s.entry = e)
  where t.entry = e;
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION public.tally_votes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e uuid := coalesce(new.entry, old.entry);
  w int;
  d int;
  dj int;
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.entries where id = e) then return null; end if;
  w := case when coalesce(new.kind, old.kind) = 'scout' then coalesce(public.scout_weight_of(e), 1) else 1 end;
  d := w * (coalesce(case when tg_op = 'DELETE' then 0 else new.n end, 0) - coalesce(case when tg_op = 'INSERT' then 0 else old.n end, 0));
  dj := case when coalesce(new.kind, old.kind) = 'scout' then d else 0 end;
  if d = 0 then return null; end if;
  update public.tally t set
    votes = t.votes + d,
    scout_votes = t.scout_votes + dj,
    reached_at = case when d > 0 then now()
      else coalesce((select max(v.created_at) from public.votes v where v.entry = e and v.n > 0), t.reached_at) end
  where t.entry = e;
  return null;
end $function$;
