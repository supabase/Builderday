-- Who runs the final (2026-12-11): besides the people named in the code (FINAL_PICKERS), the emails they add on the
-- desk's Final tab. They see that tab, enter the global 1st to 3rd and publish them, and add or remove others.
-- A new table only: nothing else changes. No policy: only the server (service role) reads and writes it.
create table if not exists public.final_pickers (
  event text not null references public.events (id) on delete cascade,
  email text not null check (email = lower(email) and position('@' in email) > 1),
  added_by uuid references public.people (id) on delete set null,
  at timestamptz not null default now(),
  primary key (event, email)
);
alter table public.final_pickers enable row level security;
revoke all on public.final_pickers from anon, authenticated;
grant select, insert, delete on public.final_pickers to service_role;
