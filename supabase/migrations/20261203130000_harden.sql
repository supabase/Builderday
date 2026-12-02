-- Closing seven doors the public anon key could reach.
--
-- 1. A person is linked to a Supabase Auth user only by the site's server, after a sign-in it checked itself (a
--    supabase.com account or a code from the inbox). Before, a database trigger linked every confirmed Auth user, and
--    Auth's own sign-up (open to the public anon key, and confirming by itself) could make a confirmed account for any
--    address, vote as it, or take over a listed person who had not signed in yet. Users the server has signed in carry
--    hd=true in their app metadata, which only the service role can set; one without it is replaced at the next sign-in.
-- 2. The global top 3 are read through the server only, once an admin has published them.
-- 3. Entry flags (the checks' notes for hosts) are not readable by every signed-in account.
-- 4. The desk's live pulses say nothing about votes while a city's counts are hidden.
-- 5. A scene's notes (the host's speaker notes) are read by hosts only, through the server.
-- 6. Before building starts, a vote's refusal says when voting opens in plain words (it read "opens 0 minutes into
--    building").
-- 7. An account only ever signed in by an email code (anyone can make new addresses) votes only with a place on one of
--    the event's lists. A supabase.com account votes as before. An event can open code votes to all (the internal run,
--    where only the team can sign in).

drop trigger if exists auth_user_person on auth.users;
drop function if exists public.link_auth_user();
update auth.users u set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb) || '{"hd": true}'::jsonb
  where exists (select 1 from public.people p where p.auth_user = u.id);

drop policy if exists pick_read on public.pick;
revoke select on public.pick from anon, authenticated;

revoke select (flags) on public.entries from authenticated;

create or replace function public.desk_pulse() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c text;
begin
  if tg_table_name = 'cities' then
    c := coalesce(new.id, old.id);
  elsif tg_table_name = 'entry_checks' then
    select e.city into c from public.entries e where e.id = coalesce(new.entry, old.entry);
  else
    c := coalesce(new.city, old.city);
  end if;
  if c is not null and not (tg_table_name = 'tally' and public.counts_hidden(c)) then
    begin
      perform realtime.send(jsonb_build_object('t', tg_table_name), 'change', 'desk:' || c, false);
    exception when others then
      null;  -- a message that cannot be sent never stops the change itself
    end;
  end if;
  return null;
end $$;
revoke all on function public.desk_pulse() from public, anon, authenticated;

alter table public.people add column if not exists signed_in_via text check (signed_in_via in ('supabase', 'code'));
update public.people set signed_in_via = 'supabase' where signed_in_via is null and account_created_at is not null;
alter table public.events add column if not exists code_votes_open boolean not null default false;
update public.events set code_votes_open = true where id = 'internal-2026';

revoke select on public.scenes from anon, authenticated;
grant select (id, city, position, kind, title, data, hidden, event, created_at) on public.scenes to anon, authenticated;

create or replace function public.cast_vote(entry_id uuid, from_ip inet default null) returns public.tally
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := public.me();
  e public.entries; c public.cities; ev public.events; t public.tally;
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
  insert into public.votes (entry, person, kind, n, ip) values (entry_id, who, 'public', 1, from_ip)
  on conflict (entry, person) where kind = 'public' do nothing;
  select * into t from public.tally where tally.entry = entry_id;
  if public.counts_hidden(c.id) then t.votes := null; t.judge_votes := null; t.reached_at := null; t.score_sum := null; t.score_n := null; end if;
  return t;
end $$;

create or replace function public.judge_vote(entry_id uuid, delta int) returns public.tally
language plpgsql security definer set search_path = '' as $$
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
  r := public.judge_role(who, e.city);
  if r.id is null then raise exception 'Only a judge for % can do that.', c.name using errcode = '42501'; end if;
  if ev.decide = 'votes' then raise exception 'In % the votes decide; judges do not vote.', ev.short using errcode = 'P0001'; end if;
  if ev.judging = 'scores' then raise exception 'In % judges score each project instead.', ev.short using errcode = 'P0001'; end if;
  if c.build_start is null then
    raise exception '%', 'Judges in ' || c.name || case when coalesce(ev.judge_at, ev.public_at, 0) = 0 then ' vote once building starts.'
      else ' vote from ' || coalesce(ev.judge_at, ev.public_at) || ' minutes after building starts.' end using errcode = 'P0001';
  end if;
  if not public.voting_open(c) then raise exception 'Voting in % has closed.', c.name using errcode = 'P0001'; end if;
  if now() < public.judge_from(c) then
    raise exception 'Judges in % vote from %.', c.name, public.local_hhmm(c, public.judge_from(c)) using errcode = 'P0001';
  end if;
  if public.is_maker(who, e) then raise exception 'You can’t vote for your own project.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('judge:' || who::text));
  select coalesce(sum(v.n), 0) into used from public.votes v join public.entries x on x.id = v.entry
    where v.person = who and v.kind = 'judge' and x.event = e.event and (r.city is null or x.city = r.city);
  select coalesce(sum(n), 0) into here from public.votes where person = who and kind = 'judge' and votes.entry = entry_id;
  if used + delta > r.budget then raise exception 'You have % of your % votes left.', r.budget - used, r.budget using errcode = 'P0001'; end if;
  if here + delta < 0 then raise exception 'You have % on this project.', here using errcode = 'P0001'; end if;
  insert into public.votes (entry, person, kind, n) values (entry_id, who, 'judge', delta);
  select * into t from public.tally where tally.entry = entry_id;
  return t;
end $$;
