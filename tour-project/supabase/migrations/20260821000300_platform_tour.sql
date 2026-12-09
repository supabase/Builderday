-- platform-tour — the whole tour in its own schema.
--
-- Authored as end state. The old tree built this across four migrations
-- (20260717000002_tour, ..._tour_sample_rows_value_copy, ..._tour_enrichments,
-- 20260805000000_tour_table_cascade), each redefining create_session_table as
-- the beat evolved. A fresh instance gets the final version once.
--
-- This demo is unusual: its signature beat CREATES A TABLE ON STAGE. So the
-- schema below is only half the story — tour.create_session_table() is the
-- other half, and it emits tables, policies, grants and a publication
-- membership at runtime. A schema diff cannot see those, which is why this
-- demo needs a live rehearsal on its instance and not just a diff.

create schema if not exists tour;
grant usage on schema tour to authenticated, anon, service_role;

-- ---------------------------------------------------------------------------
-- tour.content — the facts on the opening slide: headline, developer and star
-- counts, the customer roster behind the marquee.
--
-- Was console.tour_content. Only this demo reads it, so it belongs here; the
-- `console` junk drawer is gone. Seeded from supabase/seed/tour/facts.json by
-- `npm run seed:tour-content`, and editable live from /admin.
-- ---------------------------------------------------------------------------
create table if not exists tour.content (
  id text primary key default 'default',
  facts jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

alter table tour.content enable row level security;

drop policy if exists "content readable" on tour.content;
create policy "content readable"
  on tour.content for select to authenticated using (true);

drop policy if exists "content writable by presenter" on tour.content;
create policy "content writable by presenter"
  on tour.content for all to authenticated
  using (public.current_role_of() = 'presenter')
  with check (public.current_role_of() = 'presenter');

-- ---------------------------------------------------------------------------
-- tour.sessions — one row per live tour. `slug` namespaces the table created
-- on stage, so two presenters in parallel meetings never collide.
-- ---------------------------------------------------------------------------
create table if not exists tour.sessions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table tour.sessions enable row level security;

drop policy if exists "sessions select own or presenter" on tour.sessions;
create policy "sessions select own or presenter"
  on tour.sessions for select to authenticated
  using (created_by = auth.uid() or public.current_role_of() = 'presenter');

drop policy if exists "sessions insert own or presenter" on tour.sessions;
create policy "sessions insert own or presenter"
  on tour.sessions for insert to authenticated
  with check (created_by = auth.uid() or public.current_role_of() = 'presenter');

drop policy if exists "sessions delete own or presenter" on tour.sessions;
create policy "sessions delete own or presenter"
  on tour.sessions for delete to authenticated
  using (created_by = auth.uid() or public.current_role_of() = 'presenter');

-- ---------------------------------------------------------------------------
-- tour.notes_fallback — the shape the session tables take, kept as a real
-- table so the Edge Function and the UI have something to type against before
-- any session exists.
-- ---------------------------------------------------------------------------
create table if not exists tour.notes_fallback (
  id bigint generated always as identity primary key,
  title text,
  body text,
  created_at timestamptz not null default now()
);

alter table tour.notes_fallback enable row level security;

drop policy if exists notes_read on tour.notes_fallback;
create policy notes_read on tour.notes_fallback
  for select to authenticated using (true);

drop policy if exists notes_write on tour.notes_fallback;
create policy notes_write on tour.notes_fallback
  for insert to authenticated with check (true);

-- ---------------------------------------------------------------------------
-- tour.enrichments — what the enrich-note Edge Function wrote back: category,
-- priority, entities, plus the model and region that produced it.
-- ---------------------------------------------------------------------------
create table if not exists tour.enrichments (
  id uuid primary key default gen_random_uuid(),
  session_slug text not null,
  note text not null,
  category text not null,
  priority text not null,
  entities jsonb not null default '[]',
  sync_to text not null,
  model text not null,
  region text not null,
  execution_ms int not null,
  created_at timestamptz not null default now()
);

alter table tour.enrichments enable row level security;

drop policy if exists "enrichments select authenticated" on tour.enrichments;
create policy "enrichments select authenticated"
  on tour.enrichments for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- The live-DDL beat.
--
-- Every function here is SECURITY DEFINER because it issues DDL, which an
-- `authenticated` caller cannot do. That makes the guard the security boundary:
-- _assert_tour_writer is the only thing standing between a signed-in user and
-- arbitrary table creation, so it is checked first in every entry point.
-- ---------------------------------------------------------------------------

-- Presenter, or the service role acting on their behalf. Reads the JWT claim
-- directly for service_role because current_role_of() looks up public.profiles,
-- which the service role has no row in.
create or replace function tour._assert_tour_writer()
returns void
language plpgsql stable security definer
set search_path = 'public'
as $$
begin
  if coalesce(public.current_role_of(), '') <> 'presenter'
    and coalesce(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
      ''
    ) <> 'service_role'
  then
    raise exception 'presenter role required';
  end if;
end;
$$;

-- Unguarded internal: the slug pattern is re-checked here because this is
-- reachable from sweep_expired, which iterates rows rather than user input.
create or replace function tour._cleanup_session(session_slug text)
returns void
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
begin
  if session_slug !~ '^[a-z0-9]{8}$' then
    raise exception 'invalid session slug: expected 8 lowercase alphanumeric characters';
  end if;
  execute format('drop table if exists tour.%I', 'notes_' || session_slug);
  delete from tour.sessions where slug = session_slug;
end;
$$;

create or replace function tour.cleanup_session(session_slug text)
returns void
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
begin
  perform tour._assert_tour_writer();
  perform tour._cleanup_session(session_slug);
end;
$$;

create or replace function tour.create_session_table(session_slug text)
returns text
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
declare
  tbl text;
  n bigint;
begin
  perform tour._assert_tour_writer();
  if session_slug !~ '^[a-z0-9]{8}$' then
    raise exception 'invalid session slug: expected 8 lowercase alphanumeric characters';
  end if;
  tbl := 'notes_' || session_slug;

  -- <explain:tour-create-table>
  -- Session-namespaced so two presenters in parallel meetings never collide.
  execute format(
    'create table if not exists tour.%I ('
    || 'id bigint generated always as identity primary key, '
    || 'title text, '
    || 'body text, '
    || 'created_at timestamptz not null default now())',
    tbl
  );
  execute format('alter table tour.%I enable row level security', tbl);

  -- Signed-in users read and write. No policy is created for `anon`, so the
  -- same insert from an anonymous client raises 42501.
  execute format('drop policy if exists notes_read on tour.%I', tbl);
  execute format(
    'create policy notes_read on tour.%I for select to authenticated using (true)',
    tbl
  );
  execute format('drop policy if exists notes_write on tour.%I', tbl);
  execute format(
    'create policy notes_write on tour.%I for insert to authenticated with check (true)',
    tbl
  );
  execute format('grant select, insert on tour.%I to authenticated', tbl);

  -- Deliberate: anon holds the privilege and is still refused, so the error
  -- the room reads names row-level security instead of a missing grant.
  execute format('grant insert on tour.%I to anon', tbl);
  execute format('grant all on tour.%I to service_role', tbl);

  -- The table joins the realtime publication as it is created, so a
  -- subscription started seconds later receives its writes.
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'tour'
         and tablename = tbl
     )
  then
    execute format('alter publication supabase_realtime add table tour.%I', tbl);
  end if;
  -- </explain:tour-create-table>

  execute format('select count(*) from tour.%I', tbl) into n;
  if n = 0 then
    execute format(
      'insert into tour.%I (title, body) values '
      || '(''Created live'', ''This table did not exist a moment ago.''), '
      || '(''Instant API'', ''PostgREST turned it into a REST endpoint automatically.''), '
      || '(''Secured by default'', ''Row-level security applies here like any other table.'')',
      tbl
    );
  end if;

  return tbl;
end;
$$;

-- Reaper for sessions nobody cleaned up. Two hours is well past any meeting.
create or replace function tour.sweep_expired(max_age interval default '02:00:00')
returns integer
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
declare
  s record;
  n int := 0;
begin
  perform tour._assert_tour_writer();
  for s in
    select slug from tour.sessions where created_at < now() - max_age
  loop
    perform tour._cleanup_session(s.slug);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Storage.
--
-- `branding` is public: reference-customer marks behind the opening marquee,
-- read anonymously, written only by the service role from /admin. Seeded by
-- `npm run seed:tour-content`.
--
-- `ingest` is private and presenter-only — the storage beat uploads a file and
-- reads it back, and "lift the hood" opens this bucket.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do update set public = true;

insert into storage.buckets (id, name, public)
values ('ingest', 'ingest', false)
on conflict (id) do update set public = false;

drop policy if exists "branding public read" on storage.objects;
create policy "branding public read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'branding');

drop policy if exists "ingest bucket presenter read" on storage.objects;
create policy "ingest bucket presenter read" on storage.objects
  for select to authenticated
  using (bucket_id = 'ingest' and public.current_role_of() = 'presenter');

drop policy if exists "ingest bucket presenter write" on storage.objects;
create policy "ingest bucket presenter write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ingest' and public.current_role_of() = 'presenter');

drop policy if exists "ingest bucket presenter delete" on storage.objects;
create policy "ingest bucket presenter delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'ingest' and public.current_role_of() = 'presenter');

grant all on all tables in schema tour to service_role;
grant select, insert on tour.notes_fallback to authenticated;
grant select on tour.content, tour.enrichments to authenticated;
grant select, insert, delete on tour.sessions to authenticated;
grant usage, select on all sequences in schema tour to authenticated, service_role;

grant execute on function tour.create_session_table(text) to authenticated, service_role;
grant execute on function tour.cleanup_session(text) to authenticated, service_role;
grant execute on function tour.sweep_expired(interval) to authenticated, service_role;
revoke execute on function tour._assert_tour_writer() from authenticated, anon;
revoke execute on function tour._cleanup_session(text) from authenticated, anon;
