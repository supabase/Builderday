-- The Supabase team's own vote on the finalists (2026-12-10). Everyone who sees the whole event on the desk (its admins,
-- so every Supabase account) gives up to a few votes, one per project, to the finalists of places whose voting has
-- closed; the desk's Final tab ranks the finalists by these votes, beside the global 1st to 3rd that are entered by hand.
-- Private: no policy, nothing for anon or signed-in browsers; only the server (service role) reads and writes it.
create table if not exists public.team_votes (
  event text not null references public.events (id) on delete cascade,
  entry uuid not null references public.entries (id) on delete cascade,
  person uuid not null references public.people (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (event, entry, person)
);
create index if not exists team_votes_person on public.team_votes (event, person);
alter table public.team_votes enable row level security;
revoke all on public.team_votes from anon, authenticated;
grant select, insert, delete on public.team_votes to service_role;
