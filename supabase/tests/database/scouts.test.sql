-- Scouts and the votes per person, on the server: a scout votes on the city page like everyone, and each of their
-- votes counts as the event's scout weight; nobody but the server can read the weight or who is a scout. Every voter
-- has the event's votes per person in a city, one per project; a vote on a hidden entry holds no slot.
begin;
select plan(17);

update public.events set show_at = null, vote_budget = 2, scout_weight = 5 where id = 'builder-day-2026';

insert into public.cities (id, i, name, zone, offset_min, planned_start, build_start, build_end, vote_end, event)
values ('t-live', 100, 'Testville', 'UTC', 0, now() - interval '10 minutes', now() - interval '10 minutes', now() + interval '80 minutes', now() + interval '110 minutes', 'builder-day-2026'),
       ('t-other', 103, 'Otherville', 'UTC', 0, now() - interval '10 minutes', now() - interval '10 minutes', now() + interval '80 minutes', now() + interval '110 minutes', 'builder-day-2026');

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner.x@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'owner.y@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'owner.z@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'scout.city@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'scout.all@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a6', 'voter@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a7', 'voter.h@t.test', now());
insert into public.people (email, auth_user, signed_in_via)
select email, id, 'supabase' from auth.users where id::text like '00000000-0000-0000-0000-0000000000a_';

insert into public.people (email) values ('owner.o@t.test');
insert into public.entries (id, city, owner, slug, name, url) values
  ('20000000-0000-0000-0000-00000000000a', 't-live', (select id from public.people where email = 'owner.x@t.test'), 'x', 'Entry X', 'https://x.test'),
  ('20000000-0000-0000-0000-00000000000b', 't-live', (select id from public.people where email = 'owner.y@t.test'), 'y', 'Entry Y', 'https://y.test'),
  ('20000000-0000-0000-0000-00000000000c', 't-live', (select id from public.people where email = 'owner.z@t.test'), 'z', 'Entry Z', 'https://z.test'),
  ('20000000-0000-0000-0000-00000000000d', 't-live', (select id from public.people where email = 'scout.city@t.test'), 's', 'Scout''s own', 'https://s.test'),
  ('20000000-0000-0000-0000-00000000000e', 't-other', (select id from public.people where email = 'owner.o@t.test'), 'o', 'Entry O', 'https://o.test');
update public.entries set held_at = null where city in ('t-live', 't-other');
insert into public.roles (person, role, city, event) values
  ((select id from public.people where email = 'scout.city@t.test'), 'scout', 't-live', 'builder-day-2026'),
  ((select id from public.people where email = 'scout.all@t.test'), 'scout', null, 'builder-day-2026');

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.votes_of(e text) returns int language sql as $$ select votes from public.tally where entry = e::uuid $$;
grant execute on function pg_temp.as_user(text), pg_temp.votes_of(text) to public;

-- a scout for the city
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
set local role authenticated;
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000a') $$, 'a scout votes like anyone');
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000a'), 5, 'and the vote counts as the scout weight');
select lives_ok($$ select public.take_back_vote('20000000-0000-0000-0000-00000000000a') $$, 'a scout can take it back');
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000a'), 0, 'and all of it leaves the tally');
select throws_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000d') $$, 'P0001', 'You can’t vote for your own project.', 'a scout cannot vote for their own project');
select throws_ok($$ select weight from public.votes $$, '42501', null, 'a signed-in person cannot read the weight');
select throws_ok($$ select public.scout_role(public.me(), 't-live') $$, '42501', null, 'nor ask who is a scout');
reset role;

-- a scout for the whole event weighs in every place
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000e');
reset role;
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000e'), 5, 'a scout for the whole event counts in any place');

-- everyone else counts 1, and has the votes per person
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000a');
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000a'), 1, 'anyone else counts 1');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000b') $$, 'a second vote goes in');
select throws_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'P0001',
  'You have used your 2 votes in Testville. Take one back to vote for this project.', 'not past the votes per person');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000a') $$, 'voting again for a project already voted for is not refused');
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000a'), 1, 'and changes nothing');
select public.take_back_vote('20000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'taking one back frees it');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000e') $$, 'the votes are per place');
reset role;

-- a vote on an entry hidden since holds no slot
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000a');
reset role;
update public.entries set hidden_at = now() where id = '20000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'a vote on a hidden entry holds no slot');
reset role;

-- removing a scout leaves what they gave
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000c');
reset role;
delete from public.roles where person = (select id from public.people where email = 'scout.city@t.test');
select is(pg_temp.votes_of('20000000-0000-0000-0000-00000000000c'), 7, 'a removed scout''s votes stay as they were');

select * from finish();
rollback;
