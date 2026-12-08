-- BASELINE — applied to every Demo Instance, whatever demo it runs.
--
-- Copied verbatim into each supabase/demos/<slug>/migrations/. A test asserts
-- the copies stay byte-identical; `npm run baseline:sync` propagates a change.
-- Do not edit a copy — edit this file and sync.
--
-- Deliberately small. Everything a single demo owns lives in that demo's own
-- schema, so an instance shows exactly two schemas in Studio: `public` (this
-- file) and the demo's.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- public.profiles — auth.uid() → role. Personas differ only in role, which is
-- what makes the RLS story legible: same query, different row count.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('presenter', 'admin', 'agent')),
  display_name text not null,
  title text not null default ''
);

alter table public.profiles enable row level security;

drop policy if exists "profiles are readable by authenticated users" on public.profiles;
create policy "profiles are readable by authenticated users"
  on public.profiles for select to authenticated using (true);

-- Security definer so a policy can call it without the caller needing read on
-- profiles. Every demo's RLS reads roles through this one function, so a drift
-- here would break persona switching in exactly one instance — which is why the
-- byte-identical test exists.
create or replace function public.current_role_of()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- public.settings — presenter-tunable demo settings, keyed
-- `demo.<slug>.<key>` and written from the M menu, so a choice made while
-- prepping survives a reload.
--
-- Was console.settings. The `console` schema held eight tables, six of which
-- belonged to exactly one demo; those moved to their demo's schema and the
-- schema was dropped. Keeping one for a single settings table would put a
-- schema on screen whose name promised more than it held.
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

drop policy if exists "settings readable" on public.settings;
create policy "settings readable"
  on public.settings for select to authenticated using (true);

drop policy if exists "settings writable by presenter" on public.settings;
create policy "settings writable by presenter"
  on public.settings for all to authenticated
  using (public.current_role_of() = 'presenter')
  with check (public.current_role_of() = 'presenter');
