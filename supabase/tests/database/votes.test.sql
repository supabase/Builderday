-- The voting rules, on the server:
-- one public vote per project per confirmed email; not on your own entry; nothing before building starts, after
-- voting closes or while it is paused; a scout votes with the same key, one vote per project, each worth the scout
-- weight and counted apart; a tie goes to who reached the count first. Also: only a host starts or extends the clock, only for their city.
begin;
select plan(34);

-- the counts show and the scouts vote from the first minute here, so the rules can be read ten minutes in (the event's own
-- 60-minute hold is covered by supabase/scripts/hidden-test.mjs); rolled back with everything else
update public.events set show_at = null, scout_at = 0, scout_weight = 20 where id = 'builder-day-2026';

-- a test city of our own, live: building started ten minutes ago
insert into public.cities (id, i, name, zone, offset_min, planned_start, build_start, build_end, vote_end, event)
values ('t-live', 100, 'Testville', 'UTC', 0, now() - interval '10 minutes', now() - interval '10 minutes', now() + interval '80 minutes', now() + interval '110 minutes', 'builder-day-2026'),
       ('t-done', 101, 'Doneville', 'UTC', 0, now() - interval '3 hours', now() - interval '3 hours', now() - interval '90 minutes', now() - interval '60 minutes', 'builder-day-2026'),
       ('t-next', 102, 'Nextville', 'UTC', 0, now() + interval '1 hour', null, null, null, 'builder-day-2026');

-- people with Supabase Auth users, linked as the site's server links them after a sign-in it checked
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'builder.a@t.test', now()),
  ('00000000-0000-0000-0000-00000000000b', 'builder.b@t.test', now()),
  ('00000000-0000-0000-0000-00000000000c', 'voter.c@t.test', now()),
  ('00000000-0000-0000-0000-00000000000d', 'scout.d@t.test', now()),
  ('00000000-0000-0000-0000-00000000000e', 'scout.e@t.test', now()),
  ('00000000-0000-0000-0000-00000000000f', 'host.f@t.test', now());
create temp table mine as select id, email from auth.users where id::text like '00000000-0000-0000-0000-00000000000_';
select is((select count(*)::int from public.people where email in (select email from mine)), 0, 'a confirmed Auth user alone is not a person');
insert into public.people (email, auth_user, signed_in_via) select email, id, 'supabase' from mine;
select is((select count(*)::int from public.people where auth_user in (select id from mine)), 6, 'each linked sign-in is a person');

insert into public.entries (id, city, owner, slug, name, url) values
  ('10000000-0000-0000-0000-00000000000a', 't-live', (select id from public.people where email = 'builder.a@t.test'), 'a', 'Entry A', 'https://a.test'),
  ('10000000-0000-0000-0000-00000000000b', 't-live', (select id from public.people where email = 'builder.b@t.test'), 'b', 'Entry B', 'https://b.test');
insert into public.people (email) values ('owner.done@t.test'), ('owner.next@t.test');
insert into public.entries (id, city, owner, slug, name, url) values
  ('10000000-0000-0000-0000-0000000000d0', 't-done', (select id from public.people where email = 'owner.done@t.test'), 'd', 'Entry D', 'https://d.test'),
  ('10000000-0000-0000-0000-0000000000e0', 't-next', (select id from public.people where email = 'owner.next@t.test'), 'n', 'Entry N', 'https://n.test');
-- a new entry is held until its submit has been checked (20261204100000_hold_and_order); these are checked already
update public.entries set held_at = null where city in ('t-live', 't-done', 't-next');
insert into public.roles (person, role, city, event) values
  ((select id from public.people where email = 'scout.d@t.test'), 'scout', 't-live', 'builder-day-2026'),
  ((select id from public.people where email = 'scout.e@t.test'), 'scout', 't-done', 'builder-day-2026'),
  ((select id from public.people where email = 'host.f@t.test'), 'host', 't-live', 'builder-day-2026');

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.votes_of(e text) returns int language sql as $$ select votes from public.tally where entry = e::uuid $$;
grant execute on function pg_temp.as_user(text), pg_temp.votes_of(text) to public;

-- a voter
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, 'a confirmed email can vote while building');
select is(pg_temp.votes_of('10000000-0000-0000-0000-00000000000a'), 1, 'the vote is in the tally');
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, 'voting twice does not fail');
select is(pg_temp.votes_of('10000000-0000-0000-0000-00000000000a'), 1, 'but counts once: one public vote per project per email');
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-0000000000d0') $$, 'P0001', 'Voting in Doneville has closed.', 'nothing after voting closes');
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-0000000000e0') $$, 'P0001', 'Voting in Nextville opens when building starts.', 'nothing before building starts');
select lives_ok($$ select public.take_back_vote('10000000-0000-0000-0000-00000000000a') $$, 'a vote can be taken back while voting is open');
select is(pg_temp.votes_of('10000000-0000-0000-0000-00000000000a'), 0, 'and leaves the tally');
select throws_ok($$ insert into public.votes (entry, person, kind) values ('10000000-0000-0000-0000-00000000000a', public.me(), 'public') $$, '42501', null, 'votes cannot be written around the function');
reset role;

-- an account only signed in by an email code: votes only with a place on a list
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000c1', 'code.only@t.test', now());
insert into public.people (email, auth_user, signed_in_via) values ('code.only@t.test', '00000000-0000-0000-0000-0000000000c1', 'code');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000b') $$, 'P0001', 'Sign in with your Supabase account to vote.', 'an email-code account with no place cannot vote');
reset role;
insert into public.passes (person, city, source) values ((select id from public.people where email = 'code.only@t.test'), 't-live', 'luma');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000b') $$, 'with a place on the list it can');
select lives_ok($$ select public.take_back_vote('10000000-0000-0000-0000-00000000000b') $$, 'and take it back');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
reset role;

-- a builder, on their own entry
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, 'P0001', 'You can’t vote for your own project.', 'not on your own entry');
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000b') $$, 'a builder can vote for someone else');
reset role;

-- paused
update public.cities set voting_paused = true where id = 't-live';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000b') $$, 'P0001', 'Voting is paused in Testville.', 'nothing while voting is paused');
reset role;
update public.cities set voting_paused = false where id = 't-live';

-- a hidden entry takes no votes
update public.entries set hidden_at = now() where id = '10000000-0000-0000-0000-00000000000b';
set local role authenticated;
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000b') $$, 'P0002', null, 'a hidden entry takes no votes');
reset role;
update public.entries set hidden_at = null where id = '10000000-0000-0000-0000-00000000000b';

-- anyone not signed in
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, '42501', null, 'the public cannot vote without an email');
reset role;

-- a scout: the same Vote key, one vote per project, each worth the scout weight (20 here), counted apart
select pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
set local role authenticated;
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, 'a scout votes with the same key as anyone');
select lives_ok($$ select public.cast_vote('10000000-0000-0000-0000-00000000000a') $$, 'voting twice does not fail');
select throws_ok($$ select public.scout_vote('10000000-0000-0000-0000-00000000000a', 3) $$, 'P0001', 'Scouts vote with the Vote key, one vote per project, like everyone.', 'a scout cannot put several votes on one project');
select lives_ok($$ select public.take_back_vote('10000000-0000-0000-0000-00000000000a') $$, 'a scout can take a vote back');
select public.cast_vote('10000000-0000-0000-0000-00000000000a');
select public.cast_vote('10000000-0000-0000-0000-00000000000b');
select is((select used from public.my_scouting('t-live')), 2, 'a scout sees what they used');
reset role;
select is((select array_agg(n order by entry) from public.votes where kind = 'scout' and person = (select id from public.people where email = 'scout.d@t.test')), array[1, 1], 'one scout vote per project');
select is((select array[votes, scout_votes] from public.tally where entry = '10000000-0000-0000-0000-00000000000a'), array[20, 20], 'scout votes add to the tally and are counted apart');

-- a scout for another city votes there as anyone
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
set local role authenticated;
select public.cast_vote('10000000-0000-0000-0000-00000000000b');
reset role;
select is((select array_agg(kind) from public.votes where person = (select id from public.people where email = 'scout.e@t.test')), array['public'], 'a scout for another city votes there as anyone');

-- a tie goes to who reached the count first: B reached 21 after A reached 20; A then reaches 21 later
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
set local role authenticated;
select public.cast_vote('10000000-0000-0000-0000-00000000000b');
reset role;
update public.tally set reached_at = now() - interval '5 minutes' where entry = '10000000-0000-0000-0000-00000000000b';
insert into public.votes (entry, person, kind, n) values ('10000000-0000-0000-0000-00000000000a', (select id from public.people where email = 'host.f@t.test'), 'public', 1);
select is((select array_agg(e.slug order by t.votes desc, t.reached_at) from public.tally t join public.entries e on e.id = t.entry where t.city = 't-live'),
  array['b', 'a'], 'a tie goes to who reached that count first');

-- the clock: only a host, only for their city
select pg_temp.as_user('00000000-0000-0000-0000-00000000000f');
set local role authenticated;
select throws_ok($$ select public.start_building('t-next') $$, '42501', null, 'a host cannot start another city');
select throws_ok($$ select public.start_building('t-live') $$, 'P0001', 'The clock in this city has already started.', 'the clock starts once');
select lives_ok($$ select public.add_minutes('t-live', 'build', 5) $$, 'a host adds minutes to their city');
select throws_ok($$ select public.end_early('t-live', 'vote') $$, '42501', null, 'only a super admin ends voting early');
reset role;

-- deleting an entry that has votes takes its votes and tally with it; deleting a person takes their entry too
select lives_ok($$ delete from public.entries where id = '10000000-0000-0000-0000-00000000000b' $$, 'an entry with votes can be deleted');
insert into public.votes (entry, person, kind, n) values ('10000000-0000-0000-0000-00000000000a', (select id from public.people where email = 'host.f@t.test'), 'scout', 2);
select lives_ok($$ delete from public.people where email = 'builder.a@t.test' $$, 'a person whose entry has public and scout votes can be removed');

select * from finish();
rollback;
