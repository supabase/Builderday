-- When the vote on the finalists (/final, 20261210100000_final_votes) is open: an admin opens it on the desk's Final tab
-- for a set time, adds time or closes it early. One row per event; no row means it has not opened. A new table only:
-- nothing else changes. No policy: only the server (service role) reads and writes it.
create table if not exists public.final_vote_window (
  event text primary key references public.events (id) on delete cascade,
  opens_at timestamptz not null,
  ends_at timestamptz not null check (ends_at >= opens_at),
  set_by uuid references public.people (id) on delete set null,
  at timestamptz not null default now()
);
alter table public.final_vote_window enable row level security;
revoke all on public.final_vote_window from anon, authenticated;
grant select, insert, update, delete on public.final_vote_window to service_role;
