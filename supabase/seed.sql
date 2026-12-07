-- Local seed. Safe to run on a stack that already has cities (every insert skips what is there): the places the tests
-- build in (Tokyo and Berlin), the day's fourteen places, each place's default deck and stage row, a few people with
-- roles, and sample entries with votes in Berlin and London. Every person and entry here is made up; addresses end in
-- .test. Never load it into the cloud project.

insert into public.cities (id, i, name, zone, offset_min, planned_start, event) values
  ('tokyo',  200, 'Tokyo',  'Asia/Tokyo',    540, '2026-12-10 09:00+09', 'builder-day-2026'),
  ('berlin', 201, 'Berlin', 'Europe/Berlin',  60, '2026-12-10 09:00+01', 'builder-day-2026')
on conflict (id) do nothing;

-- the day's fourteen places, as lib/day-data.ts has them, each at its Luma start (supabase/scripts/day-seed.mjs moves
-- them to any moment of the day for trying the site out)
insert into public.cities (id, i, name, zone, offset_min, planned_start, event) values
  ('seoul',          0, 'Seoul',          'Asia/Seoul',                540, '2026-12-10 18:30+09', 'builder-day-2026'),
  ('singapore',      1, 'Singapore',      'Asia/Singapore',            480, '2026-12-10 18:00+08', 'builder-day-2026'),
  ('peshawar',       2, 'Peshawar',       'Asia/Karachi',              300, '2026-12-10 11:30+05', 'builder-day-2026'),
  ('nouakchott',     3, 'Nouakchott',     'Africa/Nouakchott',           0, '2026-12-10 11:00+00', 'builder-day-2026'),
  ('london',         4, 'London',         'Europe/London',               0, '2026-12-10 18:00+00', 'builder-day-2026'),
  ('rosario',        5, 'Rosario',        'America/Argentina/Cordoba', -180, '2026-12-10 18:00-03', 'builder-day-2026'),
  ('santiago',       6, 'Santiago',       'America/Santiago',         -180, '2026-12-10 18:00-03', 'builder-day-2026'),
  ('manta',          7, 'Manta',          'America/Guayaquil',        -300, '2026-12-10 10:00-05', 'builder-day-2026'),
  ('new-york',       8, 'New York City',  'America/New_York',         -300, '2026-12-10 18:00-05', 'builder-day-2026'),
  ('toronto',        9, 'Toronto',        'America/Toronto',          -300, '2026-12-10 16:00-05', 'builder-day-2026'),
  ('san-salvador',  10, 'San Salvador',   'America/El_Salvador',      -360, '2026-12-10 16:00-06', 'builder-day-2026'),
  ('austin',        11, 'Austin',         'America/Chicago',          -360, '2026-12-10 17:30-06', 'builder-day-2026'),
  ('mexico-city',   12, 'Mexico City',    'America/Mexico_City',      -360, '2026-12-10 18:00-06', 'builder-day-2026'),
  ('san-francisco', 13, 'San Francisco',  'America/Los_Angeles',      -480, '2026-12-10 17:30-08', 'builder-day-2026')
on conflict (id) do nothing;

-- the default deck, as lib/stage/deck.ts writes it (no sample slides); the event's scenes can be hidden, not deleted
do $$
declare c record; k int; s record; sid uuid; first uuid;
begin
  for c in select id from public.cities x where not exists (select 1 from public.scenes where city = x.id) order by i loop
    k := 0; first := null;
    for s in select * from (values
      ('doors', 'Doors', 'On while people arrive. A host checks each builder in at the door; that unlocks Submit. Someone not on the list is added on the desk first.', false),
      ('welcome', 'Welcome', 'Say who you are and who is helping.', false),
      ('supabase', 'What Supabase is', 'Ask the question, let it sit, then one product a press. Each shows this event''s own data.', false),
      ('line', 'Prototype to Petabyte', 'Tonight is the prototype. The same backend goes all the way.', false),
      ('how', 'How it works', 'One beat a press: build, vote, the counts at 60, the close at 90. Then the rules.', false),
      ('prizes', 'The prizes', 'First the city prize, then the global 1st, 2nd and 3rd.', false),
      ('tour', 'The site', 'The city page, live. One part a press.', false),
      ('submit', 'How to submit', 'From the editor, then the web. Both need a check-in at the door. Not on the list: a host adds them on the desk; they can vote meanwhile.', false),
      ('questions', 'Questions?', 'Then go to Live and start the clock.', false),
      ('building', 'Live', 'Start the clock from here. Building and voting run together for the whole block; the counts are hidden until minute 60, then show live and judges vote. Add minutes if the room needs them. Read the top out from minute 60.', false),
      ('top3', 'The top 3', 'Call the three up; start the talk timer as each demos. Then the hosts set 1st, 2nd and 3rd on the desk, and one press per place reveals them, third first.', false),
      ('final', 'The final', 'Where to watch the final.', false)
    ) as t(kind, title, notes, hidden) loop
      k := k + 1;
      insert into public.scenes (city, position, kind, title, notes, hidden, event)
      values (c.id, k, s.kind, s.title, s.notes, s.hidden, true)
      returning id into sid;
      if k = 1 then first := sid; end if;
    end loop;
    insert into public.stage (city, scene) values (c.id, first) on conflict do nothing;
  end loop;
end $$;

-- people: a super admin, two hosts, two judges, a scout, builders and voters
insert into public.people (email, name) values
  ('owner@hackday.test', 'Owner'),
  ('host.berlin@hackday.test', 'Lena Vogel'),
  ('host.london@hackday.test', 'Sam Okafor'),
  ('judge.berlin@hackday.test', 'Ines Duarte'),
  ('judge.all@hackday.test', 'Kofi Mensah'),
  ('scout.london@hackday.test', 'Ada Mensah'),
  ('dion.zeneli@supabase.io', 'Dion')
on conflict (email) do nothing;
insert into public.roles (person, role, city, event, budget)
select p.id, r.role, r.city, case when r.role = 'super' then null else 'builder-day-2026' end, case when r.role = 'judge' then 10 else 50 end from (values
  ('owner@hackday.test', 'super', null),
  ('dion.zeneli@supabase.io', 'super', null),
  ('host.berlin@hackday.test', 'host', 'berlin'),
  ('host.london@hackday.test', 'host', 'london'),
  ('judge.berlin@hackday.test', 'judge', 'berlin'),
  ('judge.all@hackday.test', 'judge', null),
  ('scout.london@hackday.test', 'scout', 'london')
) as r(email, role, city) join public.people p on p.email = r.email
where not exists (select 1 from public.roles x where x.person = p.id and x.role = r.role and x.city is not distinct from r.city);

-- builders on the lists, checked in by a host, with their entries
create temp table b(email text, name text, city text, source text, ename text, pitch text, url text, repo text);
insert into b values
  ('mara@builder.test', 'Mara Lindqvist', 'berlin', 'luma', 'Rowboat', 'Natural-language migrations that diff and explain themselves', 'https://rowboat.example.com', 'https://github.com/mara/rowboat'),
  ('tomasz@builder.test', 'Tomasz K', 'berlin', 'luma', 'Pulse Table', 'A spreadsheet where every cell is a Realtime channel', 'https://pulse-table.example.com', 'https://github.com/tomasz/pulse-table'),
  ('ines@builder.test', 'Ines B', 'berlin', 'luma', 'Keyring', 'Passkey-only auth starter with recovery that does not suck', 'https://keyring.example.com', null),
  ('kofi@builder.test', 'Kofi A', 'berlin', 'host', 'Shelf', 'A bucket browser with versioned undo, in one file', 'https://shelf.example.com', 'https://github.com/kofi/shelf'),
  ('ana@builder.test', 'Ana Costa', 'berlin', 'luma', 'Night Ledger', 'Shift handovers for night nurses, synced live', 'https://night-ledger.example.com', 'https://github.com/ana/night-ledger'),
  ('jin@builder.test', 'Jin Park', 'berlin', 'host', 'Pocket Atlas', 'Offline maps for allotments with Storage tiles', 'https://pocket-atlas.example.com', null),
  ('wren@builder.test', 'Wren', 'berlin', 'luma', 'Copper Kettle', 'A corner-shop stock list that texts you when tea runs low', 'https://copper-kettle.example.com', null),
  ('oli@builder.test', 'Oli Hart', 'berlin', 'luma', 'Slow Relay', 'Pen pals for classrooms, one letter a day', 'https://slow-relay.example.com', null),
  ('sol@builder.test', 'Sol Rivera', 'london', 'luma', 'Glass Index', 'pgvector search over a choir''s sheet music', 'https://glass-index.example.com', 'https://github.com/sol/glass-index'),
  ('uma@builder.test', 'Uma S', 'london', 'luma', 'Field Notebook', 'Bird counts for running clubs, mapped as they come in', 'https://field-notebook.example.com', null),
  ('pia@builder.test', 'Pia N', 'london', 'host', 'Kind Inbox', 'One inbox for a food bank''s volunteers', 'https://kind-inbox.example.com', null)
;
insert into public.people (email, name) select email, name from b on conflict (email) do nothing;
insert into public.passes (person, city, source, sent_at, checked_in_at, checked_in_how)
select p.id, b.city, b.source, now() - interval '3 days', now() - interval '2 hours', 'host' from b join public.people p on p.email = b.email on conflict do nothing;
insert into public.entries (city, owner, slug, name, pitch, url, repo, via, created_at)
select b.city, p.id, lower(regexp_replace(b.ename, '[^a-zA-Z0-9]+', '-', 'g')), b.ename, b.pitch, b.url, b.repo,
  case when b.repo is null then 'web' else 'editor' end, now() - interval '1 hour'
from b join public.people p on p.email = b.email on conflict do nothing;
drop table b;

-- on the list, not checked in, no entry yet
insert into public.people (email, name) values ('femi@builder.test', 'Femi'), ('hana@builder.test', 'Hana') on conflict (email) do nothing;
insert into public.passes (person, city, source) select id, 'berlin', 'luma' from public.people where email in ('femi@builder.test', 'hana@builder.test') on conflict do nothing;

-- voters, and a spread of votes (straight into the table: the seed is not bound by the clock)
insert into public.people (email) select 'voter' || g || '@voter.test' from generate_series(1, 60) g on conflict (email) do nothing;
-- seeded entries are shown at once (a new entry is otherwise held until its first check)
update public.entries set held_at = null;

insert into public.votes (entry, person, kind, n, created_at)
select e.id, p.id, 'public', 1, now() - make_interval(mins => (abs(hashtext(e.slug || p.email)) % 50))
from public.entries e
join public.people p on p.email like 'voter%@voter.test'
where abs(hashtext(e.slug || p.email)) % 100 < (case e.slug when 'rowboat' then 70 when 'pulse-table' then 55 when 'keyring' then 50 when 'glass-index' then 60 else 25 end)
on conflict do nothing;
insert into public.votes (entry, person, kind, n, created_at)
select e.id, p.id, 'judge', 6, now() - interval '20 minutes'
from public.entries e, public.people p where e.slug = 'keyring' and p.email = 'judge.berlin@hackday.test' on conflict do nothing;
