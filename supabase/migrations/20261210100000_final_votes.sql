-- The vote on the finalists (2026-12-10). On /final anyone who may vote on the city pages gives up to a few votes, one
-- per project, to the finalists of places whose voting has closed; the desk's Final tab ranks the finalists by these
-- votes, beside the global 1st to 3rd that are entered by hand. A new table only: nothing else changes.
-- No policy, nothing for anon or signed-in browsers; only the server (service role) reads and writes it.
create table if not exists public.final_votes (
  event text not null references public.events (id) on delete cascade,
  entry uuid not null references public.entries (id) on delete cascade,
  person uuid not null references public.people (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (event, entry, person)
);
create index if not exists final_votes_person on public.final_votes (event, person);
alter table public.final_votes enable row level security;
revoke all on public.final_votes from anon, authenticated;
grant select, insert, delete on public.final_votes to service_role;
