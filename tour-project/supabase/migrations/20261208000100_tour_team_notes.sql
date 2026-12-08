-- The second Auth slide: one notes table, people on the left each selecting from it, and the policy that decides
-- what each one gets back. Every note belongs to someone; a signed-in person reads only their own, and signed out
-- reads nothing. Notes owned by people not on the slide stay unseen by everyone on it.
create table if not exists tour.team_notes (
  id bigint generated always as identity primary key,
  title text not null,
  owner uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table tour.team_notes enable row level security;

drop policy if exists "notes are their owner's" on tour.team_notes;
-- <explain:tour-team-notes-policy>
create policy "notes are their owner's"
  on tour.team_notes for select to authenticated
  using (owner = auth.uid());
-- </explain:tour-team-notes-policy>

-- anon holds the privilege and still reads nothing: the empty answer comes from row-level security
grant select on tour.team_notes to anon, authenticated;
grant all on tour.team_notes to service_role;

-- the notes, once
insert into tour.team_notes (title, owner)
select v.title, u.id
from (values
  ('Book the venue', 'dana@kestrel.explain.internal'),
  ('Order coffee', 'dana@kestrel.explain.internal'),
  ('Print badges', 'dana@kestrel.explain.internal'),
  ('Test the wifi', 'mira@kestrel.explain.internal'),
  ('Charge the mics', 'mira@kestrel.explain.internal'),
  ('Draft the run of show', 'theo@kestrel.explain.internal'),
  ('Payroll for March', 'rosa@kestrel.explain.internal')
) as v(title, email)
join auth.users u on u.email = v.email
where not exists (select 1 from tour.team_notes);
