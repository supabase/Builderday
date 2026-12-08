-- The votes per person, on the server: every voter has the event's vote_budget in a place, one per project. Taking one
-- back frees it, voting again for a project already voted for is no new vote, a vote on an entry hidden since holds no
-- place, and the votes are per place. A scout has the same votes, kept as a scout's.
begin;
select plan(8);

update public.events set show_at = null, scout_at = 0, vote_budget = 2 where id = 'builder-day-2026';

insert into public.cities (id, i, name, zone, offset_min, planned_start, build_start, build_end, vote_end, event)
values ('t-live', 100, 'Testville', 'UTC', 0, now() - interval '10 minutes', now() - interval '10 minutes', now() + interval '80 minutes', now() + interval '110 minutes', 'builder-day-2026'),
       ('t-other', 103, 'Otherville', 'UTC', 0, now() - interval '10 minutes', now() - interval '10 minutes', now() + interval '80 minutes', now() + interval '110 minutes', 'builder-day-2026');

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a6', 'voter@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a7', 'voter.h@t.test', now()),
  ('00000000-0000-0000-0000-0000000000a8', 'scout.s@t.test', now());
insert into public.people (email, auth_user, signed_in_via)
select email, id, 'supabase' from auth.users where id::text like '00000000-0000-0000-0000-0000000000a_';
insert into public.people (email) values ('owner.o@t.test'), ('owner.p@t.test'), ('owner.q@t.test'), ('owner.r@t.test');
insert into public.entries (id, city, owner, slug, name, url) values
  ('20000000-0000-0000-0000-00000000000a', 't-live', (select id from public.people where email = 'owner.o@t.test'), 'x', 'Entry X', 'https://x.test'),
  ('20000000-0000-0000-0000-00000000000b', 't-live', (select id from public.people where email = 'owner.p@t.test'), 'y', 'Entry Y', 'https://y.test'),
  ('20000000-0000-0000-0000-00000000000c', 't-live', (select id from public.people where email = 'owner.q@t.test'), 'z', 'Entry Z', 'https://z.test'),
  ('20000000-0000-0000-0000-00000000000e', 't-other', (select id from public.people where email = 'owner.r@t.test'), 'o', 'Entry O', 'https://o.test');
update public.entries set held_at = null where city in ('t-live', 't-other');
insert into public.roles (person, role, city, event, budget) values ((select id from public.people where email = 'scout.s@t.test'), 'scout', 't-live', 'builder-day-2026', 10);

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.votes_of(e text) returns int language sql as $$ select votes from public.tally where entry = e::uuid $$;
grant execute on function pg_temp.as_user(text), pg_temp.votes_of(text) to public;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000b') $$, 'a second vote goes in');
select throws_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'P0001',
  'You have used your 2 votes in Testville. Take one back to vote for this project.', 'not past the votes per person');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000a') $$, 'voting again for a project already voted for is not refused');
select public.take_back_vote('20000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'taking one back frees it');
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000e') $$, 'the votes are per place');
reset role;

-- a vote on an entry hidden since holds no place
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000a');
select public.cast_vote('20000000-0000-0000-0000-00000000000b');
reset role;
update public.entries set hidden_at = now() where id = '20000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
set local role authenticated;
select lives_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000c') $$, 'a vote on a hidden entry holds no place');
reset role;

-- a scout has the same votes per person: two votes, and the third is refused
update public.entries set hidden_at = null where id = '20000000-0000-0000-0000-00000000000a';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
set local role authenticated;
select public.cast_vote('20000000-0000-0000-0000-00000000000b');
select public.cast_vote('20000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.cast_vote('20000000-0000-0000-0000-00000000000a') $$, 'P0001',
  'You have used your 2 votes in Testville. Take one back to vote for this project.', 'a scout has the same votes per person');
reset role;
select is((select array_agg(kind || ':' || n) from public.votes where person = (select id from public.people where email = 'scout.s@t.test')), array['scout:1', 'scout:1'], 'and their votes are kept as a scout''s');

select * from finish();
rollback;
