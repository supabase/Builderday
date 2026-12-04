-- A submit is taken at once and made public only once it has been checked.
--
-- submissions: one press of Submit (from the page or the editor). The press is kept with its time (the time that
-- counts for the deadline), then worked through in steps: the preview link, the repository, the editor key, the
-- page capture, the fair-play checks. Only then is the version written into its entry and shown. Until then a first
-- entry is held (entries.held_at) and an edit leaves the version already shown in place.
--
-- A capture is a job for the page readers (sandboxes with a browser that ask for work): claim_captures hands out
-- jobs that are due, one reader each, with a lease; a reader that goes quiet loses its jobs when the lease ends.

-- the hold (the same column and rules as the hosts' hold: a held entry is not public and takes no votes)
alter table public.entries add column if not exists held_at timestamptz;
create index if not exists entries_held on public.entries (city) where held_at is not null;

create or replace function public.vote_not_held() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.entries e where e.id = new.entry and e.held_at is not null) then
    raise exception 'entry held' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists votes_not_held on public.votes;
create trigger votes_not_held before insert on public.votes for each row execute function public.vote_not_held();

drop policy if exists entries_read on public.entries;
create policy entries_read on public.entries for select
  using ((hidden_at is null and held_at is null) or owner = public.me() or public.is_host(city));

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  city text not null references public.cities (id),
  person uuid not null references public.people (id) on delete cascade,
  entry uuid references public.entries (id) on delete set null,
  first boolean not null default false,                 -- the person had no entry: this one was made, held, for it
  pressed_at timestamptz not null default now(),        -- the moment that counts for the deadline
  input jsonb not null default '{}',                    -- what was sent: links, name, the uploaded picture's path
  draft jsonb not null default '{}',                    -- the version being checked, written into the entry when shown
  steps jsonb not null default '{}',                    -- each step: wait, run, ok, warn, fail or skip, and a line
  state text not null default 'checking' check (state in ('checking', 'published', 'held', 'refused', 'replaced')),
  error text,
  field text,
  note text,                                            -- why it waits for a host
  lease timestamptz,                                    -- a function is working on it until then
  cap text not null default 'none' check (cap in ('none', 'queued', 'claimed', 'done', 'failed')),
  cap_tries int not null default 0,
  cap_after timestamptz,                                -- the next try not before
  cap_lease timestamptz,
  cap_worker text,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index submissions_person on public.submissions (person, created_at desc);
create index submissions_open on public.submissions (state, lease) where state = 'checking';
create index submissions_cap on public.submissions (cap_after) where cap = 'queued';
create index submissions_city on public.submissions (city) where state in ('checking', 'held');
alter table public.submissions enable row level security;
-- read and written by the server only (the service key); nothing for the public roles

-- the page readers, as the server started them
create table public.capture_workers (
  id text primary key,                                  -- the sandbox's id
  slots int not null default 2,
  started_at timestamptz not null default now(),
  until timestamptz not null,
  seen_at timestamptz,
  stopped_at timestamptz,
  done int not null default 0,
  failed int not null default 0
);
alter table public.capture_workers enable row level security;

-- hand out up to n due captures to one reader, oldest press first; a claim whose lease ran out is due again
create or replace function public.claim_captures(w text, n int, lease_s int default 120)
returns table (id uuid, url text, city text, tries int)
language plpgsql security definer set search_path = '' as $$
begin
  update public.capture_workers set seen_at = now() where capture_workers.id = w;
  return query
  with due as (
    select s.id from public.submissions s
    where s.state = 'checking'
      and ((s.cap = 'queued' and (s.cap_after is null or s.cap_after <= now()))
        or (s.cap = 'claimed' and s.cap_lease < now()))
    order by s.pressed_at
    limit greatest(0, least(n, 8))
    for update skip locked
  )
  update public.submissions s
     set cap = 'claimed', cap_worker = w, cap_lease = now() + make_interval(secs => lease_s), cap_tries = s.cap_tries + 1, updated_at = now()
    from due where s.id = due.id
  returning s.id, s.draft->>'url', s.city, s.cap_tries;
end $$;
revoke all on function public.claim_captures(text, int, int) from public, anon, authenticated;

-- one function at a time works on a submission: true when this caller got it
create or replace function public.lease_submission(sid uuid, secs int default 90)
returns boolean language plpgsql security definer set search_path = '' as $$
declare got boolean;
begin
  update public.submissions set lease = now() + make_interval(secs => secs), updated_at = now()
   where id = sid and state = 'checking' and (lease is null or lease < now())
  returning true into got;
  return coalesce(got, false);
end $$;
revoke all on function public.lease_submission(uuid, int) from public, anon, authenticated;

-- a reader's count of pages read and failed (for the desk and the logs)
create or replace function public.capture_worker_tally(w text, good boolean)
returns void language sql security definer set search_path = '' as $$
  update public.capture_workers set done = done + (case when good then 1 else 0 end), failed = failed + (case when good then 0 else 1 end) where id = w;
$$;
revoke all on function public.capture_worker_tally(text, boolean) from public, anon, authenticated;
