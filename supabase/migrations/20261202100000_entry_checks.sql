-- What the outside world says about each entry: its repository on GitHub (when it was made, when GitHub received each
-- push, the commits, the deploys), the page, Supabase use, and entries that share a link. The reasons add up to a score;
-- from 0.3 an entry is for a host to check in the room. It is a hold for a person to decide, never a removal.
-- Only the server reads and writes this table (entries are public, these findings are not).
create table public.entry_checks (
  entry uuid primary key references public.entries (id) on delete cascade,
  score real not null default 0,
  signals jsonb not null default '[]',        -- [{ id, w, say, link?, data? }]
  notes jsonb not null default '[]',          -- the same shape, weight 0: for hosts only
  pushes jsonb not null default '[]',         -- [{ at, bytes?, commits, force?, ref }] from GitHub's push log
  commits jsonb not null default '[]',        -- [{ at, by }] the commit dates as written by the builder's machine
  head text,                                  -- the newest push seen, to skip the rest when nothing new came in
  checked_at timestamptz,
  swept_at timestamptz,                       -- the run after building closed
  -- the host's decision: cleared (with the reasons it covers, which never come back) or removed (the entry is hidden)
  review text check (review in ('cleared', 'removed')),
  review_sig text[] not null default '{}',
  review_note text check (char_length(review_note) <= 500),
  review_by uuid references public.people (id) on delete set null,
  review_at timestamptz,
  -- the builder's word to the host, while their entry is being checked
  builder_note text check (char_length(builder_note) <= 500),
  builder_note_at timestamptz
);
alter table public.entry_checks enable row level security;

-- When the person's supabase.com account was made, read at sign-in: votes from accounts made that day are a sign of
-- stuffing for the hosts.
alter table public.people add column account_created_at timestamptz;

-- What the page capture saw of Supabase: the project ref and when its key was issued (a note for the hosts; an older
-- project is allowed).
alter table public.entry_checks add column page jsonb not null default '{}';
