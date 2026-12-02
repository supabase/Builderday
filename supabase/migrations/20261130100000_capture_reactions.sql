-- What we read from an entry's demo page after it is submitted: a screenshot (the picture, unless the person uploaded
-- one), a clip of the page scrolled from top to bottom, its icon, and which Supabase products the page called while it
-- loaded. capture says how far the reading got; only the server writes these.
alter table public.entries
  add column favicon text,
  add column clip text,
  add column products text[] not null default '{}',
  add column capture text check (capture in ('queued', 'running', 'done', 'failed')),
  add column captured_at timestamptz;
grant select (favicon, clip, products) on public.entries to anon, authenticated;

-- The clips: one public bucket, written by the server only (as the pictures).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('clips', 'clips', true, 20971520, array['video/mp4'])
on conflict (id) do nothing;

-- Reactions: six kinds, one of each per person per entry, pressed again to take back. They never count as votes. The
-- server reads and writes them (counts stay hidden with the vote counts), so nobody else is granted anything.
create table public.reactions (
  entry uuid not null references public.entries (id) on delete cascade,
  person uuid not null references public.people (id) on delete cascade,
  kind text not null check (kind in ('fire', 'mind', 'love', 'lol', 'clap', 'ship')),
  created_at timestamptz not null default now(),
  primary key (entry, person, kind)
);
create index reactions_entry on public.reactions (entry);
alter table public.reactions enable row level security;

-- Builder Day asks for the link where the project runs (it is what the capture reads)
update public.events set demo_required = true where id = 'builder-day-2026';
