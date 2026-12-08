-- People sign in with their supabase.com account, and this project keeps no users of its own for them.
--
-- Before, every sign-in made a user in this project's Auth and the browser carried that user's session. Now the server
-- checks the supabase.com login (or a code from the inbox), keeps its own signed session cookie naming the person, and
-- runs the database functions as that person through the service role, naming them in the x-hd-person header. Only the
-- service role can name someone that way: a request with the public key never reaches that branch.
--
-- The auth.uid() branch stays for the code that is live while this goes out, and is removed once the new code runs
-- everywhere (with people.auth_user and the users in this project's Auth).

create or replace function public.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select case
    when coalesce(current_setting('request.jwt.claims', true), '') <> ''
      and (current_setting('request.jwt.claims', true)::jsonb ->> 'role') = 'service_role'
    then (select p.id from public.people p
          where p.id::text = nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-hd-person', ''))
    else (select p.id from public.people p where p.auth_user is not null and p.auth_user = auth.uid())
  end
$$;

create or replace function public.is_super() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.roles r where r.person = public.me() and r.role = 'super')
$$;

create or replace function public.is_admin(ev text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_super() or exists (select 1 from public.roles r
    where r.person = public.me() and r.role = 'admin' and r.event = ev)
$$;

create or replace function public.is_host(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin(public.event_of(c)) or exists (select 1 from public.roles r
    where r.person = public.me() and r.role = 'host' and r.event = public.event_of(c) and (r.city is null or r.city = c))
$$;

create or replace function public.is_scout(c text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.roles r
    where r.person = public.me() and r.role = 'scout' and r.event = public.event_of(c) and (r.city is null or r.city = c))
$$;

-- the supabase.com account behind a person, as supabase.com names it (the account id, never its token)
alter table public.people add column if not exists supabase_id uuid;
create unique index if not exists people_supabase_id on public.people (supabase_id) where supabase_id is not null;

-- signed in at least once: the desk read that from auth_user, which new sign-ins no longer set
alter table public.people add column if not exists signed_in_at timestamptz;
update public.people set signed_in_at = coalesce(signed_in_at, created_at) where auth_user is not null;
update public.people set signed_in_via = 'code' where auth_user is not null and signed_in_via is null;

-- six-digit codes by email, made and checked by the server (Supabase Auth made them before). Only hashes are kept.
create table if not exists public.sign_in_codes (
  email text primary key,
  code_hash text not null,
  link_hash text not null,
  made_at timestamptz not null default now(),
  tries int not null default 0
);
create index if not exists sign_in_codes_link on public.sign_in_codes (link_hash);
alter table public.sign_in_codes enable row level security;
revoke all on public.sign_in_codes from anon, authenticated;
