-- A small shared rate limiter for the routes that cost money or send email (sign-in codes, page peeks, submits). Each call
-- records one hit under a key and answers whether the key is still within its allowance for the window. Server only.

create table public.rate_hits (
  k text not null,
  at timestamptz not null default now()
);
create index rate_hits_k_at on public.rate_hits (k, at desc);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from anon, authenticated;

create function public.rate_hit(key text, max_hits int, window_s int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.rate_hits (k) values (key);
  select count(*) into n from public.rate_hits where k = key and at > now() - make_interval(secs => window_s);
  /* now and then, the old rows go */
  if random() < 0.02 then delete from public.rate_hits where at < now() - interval '3 hours'; end if;
  return n <= max_hits;
end $$;
revoke all on function public.rate_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.rate_hit(text, int, int) to service_role;
