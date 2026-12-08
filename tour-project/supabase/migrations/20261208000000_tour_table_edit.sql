-- The Database slide edits its live table (insert, update, delete) from the wall, and the Auth slide carries the same
-- table on: every row has an owner, anyone signed in can read, and only a row's owner can change or delete it.
-- Signed out, reads come back empty and writes are refused. The table is made at runtime by tour.create_session_table.
create or replace function tour.create_session_table(session_slug text)
returns text
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
declare
  tbl text;
  n bigint;
  -- the first tour customer owns the starting rows, so the Database slide (which runs as her) can edit them
  first_owner uuid := (select id from auth.users where email = 'dana@kestrel.explain.internal');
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
    || 'owner uuid default auth.uid(), '
    || 'created_at timestamptz not null default now())',
    tbl
  );
  -- tables made before rows had owners gain the column, and their rows go to the first customer
  execute format('alter table tour.%I add column if not exists owner uuid default auth.uid()', tbl);
  execute format('update tour.%I set owner = $1 where owner is null', tbl) using first_owner;
  execute format('alter table tour.%I enable row level security', tbl);

  -- Signed-in users read every row and add rows as themselves. No policy is
  -- created for `anon`: its reads come back empty and its writes raise 42501.
  execute format('drop policy if exists notes_read on tour.%I', tbl);
  execute format(
    'create policy notes_read on tour.%I for select to authenticated using (true)',
    tbl
  );
  execute format('drop policy if exists notes_write on tour.%I', tbl);
  execute format(
    'create policy notes_write on tour.%I for insert to authenticated with check (owner = auth.uid())',
    tbl
  );
  -- Only a row's owner may change or remove it. Anyone else's update or delete matches no rows.
  execute format('drop policy if exists notes_update on tour.%I', tbl);
  execute format(
    'create policy notes_update on tour.%I for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid())',
    tbl
  );
  execute format('drop policy if exists notes_delete on tour.%I', tbl);
  execute format(
    'create policy notes_delete on tour.%I for delete to authenticated using (owner = auth.uid())',
    tbl
  );
  execute format('grant select, insert, update, delete on tour.%I to authenticated', tbl);

  -- Deliberate: anon holds the privileges and is still refused, so an empty read
  -- and a refused write come from row-level security instead of a missing grant.
  execute format('grant select, insert on tour.%I to anon', tbl);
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
      'insert into tour.%I (title, body, owner) values '
      || '(''Created live'', ''This table did not exist a moment ago.'', $1), '
      || '(''Instant API'', ''PostgREST turned it into a REST endpoint automatically.'', $1), '
      || '(''Secured by default'', ''Row-level security applies here like any other table.'', $1)',
      tbl
    ) using first_owner;
  end if;

  return tbl;
end;
$$;
