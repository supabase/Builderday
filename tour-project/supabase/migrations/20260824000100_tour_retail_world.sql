-- The retail world: orders, the objects listing, and the two warm tables the
-- change feed needs.
--
-- Three chapters lean on what follows:
--
--   Auth      flips between two real customers and watches the row set change
--             under one policy — identity scoping, proved rather than claimed.
--   Storage   lists storage.objects as what it is: rows in Postgres.
--   Realtime  carries a genuine postgres_changes event for an order that
--             lands while the room is watching.
--
-- The Realtime chapter is why tour.orders is published here, at migration
-- time, rather than joined to the publication at runtime like the session
-- tables in 20260821000300. A table added to supabase_realtime seconds before
-- its first event has to be picked up by a Realtime tenant that is usually
-- stone cold, and the wait lands in front of a customer. Publishing a
-- permanent table moves that cost off the stage entirely.

-- ---------------------------------------------------------------------------
-- tour.orders — the retail world's row-level-security subject.
--
-- customer_id references auth.users because that is the whole point of the
-- Auth chapter: identity is a row away, and the join is a foreign key rather
-- than an integration.
-- ---------------------------------------------------------------------------
create table if not exists tour.orders (
  id bigint generated always as identity primary key,
  order_ref text not null unique,
  customer_id uuid not null references auth.users (id) on delete cascade,
  sku text not null,
  product text not null,
  image text not null,
  status text not null default 'picking',
  total_cents integer not null default 0,
  placed_at timestamptz not null default now()
);

create index if not exists tour_orders_customer_idx on tour.orders (customer_id);
create index if not exists tour_orders_placed_idx on tour.orders (placed_at desc);

alter table tour.orders enable row level security;

-- The policy the Auth chapter puts on screen. One predicate, no role branch:
-- flipping between two customers changes auth.uid(), and the row set follows.
drop policy if exists "orders are the customer's own" on tour.orders;
-- <explain:tour-orders-policy>
create policy "orders are the customer's own"
  on tour.orders for select to authenticated
  using (customer_id = auth.uid());
-- </explain:tour-orders-policy>

-- Separate policy, not an `or` branch on the one above: the presenter's own
-- session drives the Realtime board and has to see every lane. Keeping it
-- apart means the policy the room reads stays the single predicate it claims
-- to be, and this one is still real SQL in the same catalog.
drop policy if exists "orders readable by presenter" on tour.orders;
create policy "orders readable by presenter"
  on tour.orders for select to authenticated
  using (public.current_role_of() = 'presenter');

-- ---------------------------------------------------------------------------
-- tour.order_count — the denominator.
--
-- "4 of 61 orders" is what makes filtering visible in one frame; "4 orders"
-- asks the room to remember a number from the previous slide. A customer
-- cannot count rows RLS hides from them, so the total comes from here.
-- SECURITY DEFINER and deliberately narrow: it returns one integer and can
-- leak nothing else.
-- ---------------------------------------------------------------------------
create or replace function tour.order_count()
returns bigint
language sql stable security definer
set search_path = 'tour', 'public'
as $$
  select count(*) from tour.orders;
$$;

-- ---------------------------------------------------------------------------
-- tour.list_objects — the Storage chapter's panel.
--
-- The chapter's thesis is that file metadata lives in Postgres, so storage
-- policies are row-level security like any other table. Until now the chapter
-- only said so in the presenter notes. This is the claim as a query: the
-- bucket listing IS a select against storage.objects.
--
-- SECURITY DEFINER because storage is not exposed to the Data API, and
-- guarded to the presenter for the same reason the ingest bucket is.
-- ---------------------------------------------------------------------------
create or replace function tour.list_objects(prefix text)
returns table (name text, size_bytes bigint, mime_type text, created_at timestamptz)
language plpgsql stable security definer
set search_path = 'tour', 'public', 'storage'
as $$
begin
  perform tour._assert_tour_writer();
  if prefix !~ '^tour/[a-z0-9]{8}/$' then
    raise exception 'prefix must be tour/<8-char session slug>/';
  end if;

  return query
  -- <explain:tour-storage-objects>
  -- The bucket listing is a SQL query. Object metadata are rows in
  -- storage.objects, in the same database as everything else on this tour,
  -- which is why storage policies are written in the same policy language.
  select
    o.name::text,
    (o.metadata ->> 'size')::bigint,
    (o.metadata ->> 'mimetype')::text,
    o.created_at
  from storage.objects o
  where o.bucket_id = 'ingest'
    and o.name like prefix || '%'
  order by o.created_at asc;
  -- </explain:tour-storage-objects>
end;
$$;

-- ---------------------------------------------------------------------------
-- tour.place_order — the Realtime chapter's write.
--
-- Fired by the presenter's step advance, not a button: the chapter already
-- owns one gesture (dragging a tile) and a second control would make the beat
-- read as a game show. The insert streams off the write-ahead log to both
-- panes, which is the only postgres_changes proof on the tour.
-- ---------------------------------------------------------------------------
create or replace function tour.place_order(
  customer_email text,
  sku text,
  product text,
  image text,
  total_cents integer
)
returns tour.orders
language plpgsql security definer
set search_path = 'tour', 'public'
as $$
declare
  uid uuid;
  row_out tour.orders;
begin
  perform tour._assert_tour_writer();
  select id into uid from auth.users where lower(email) = lower(customer_email);
  if uid is null then
    raise exception 'no such customer: %', customer_email;
  end if;

  insert into tour.orders (order_ref, customer_id, sku, product, image, status, total_cents)
  values (
    'A-' || lpad((floor(random() * 9000) + 1000)::text, 4, '0'),
    uid, sku, product, image, 'picking', total_cents
  )
  returning * into row_out;

  return row_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Publication membership.
--
-- tour.orders carries the Realtime chapter's change feed. tour.notes_fallback
-- is the warm table: the tour subscribes to it on mount, minutes before any
-- chapter needs Realtime, so the tenant and its replication connection are
-- already up when they do. Neither is joined to the publication at runtime,
-- so neither pays the pickup cost on stage.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'tour' and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table tour.orders;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'tour' and tablename = 'notes_fallback'
    ) then
      alter publication supabase_realtime add table tour.notes_fallback;
    end if;
  end if;
end;
$$;

-- Realtime evaluates the read policy as the subscriber, and replica identity
-- decides how much of the row the WAL carries. Full identity keeps the record
-- intact for the panes that are allowed to see it.
alter table tour.orders replica identity full;

grant select on tour.orders to authenticated;
grant all on tour.orders to service_role;
grant usage, select on all sequences in schema tour to authenticated, service_role;

grant execute on function tour.order_count() to authenticated, service_role;
grant execute on function tour.list_objects(text) to authenticated, service_role;
grant execute on function tour.place_order(text, text, text, text, integer)
  to authenticated, service_role;
