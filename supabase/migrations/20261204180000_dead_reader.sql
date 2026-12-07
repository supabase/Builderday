-- A page reader that stops answering gives its pages back at once. A busy reader says it is alive every ten seconds,
-- so a page held by one not seen for thirty seconds is handed to another instead of waiting out its lease.
create or replace function public.claim_captures(w text, n int, lease_s int default 120)
returns table (id uuid, url text, city text, tries int)
language plpgsql security definer set search_path = '' as $$
begin
  update public.capture_workers set seen_at = now() where capture_workers.id = w;
  if n <= 0 then return; end if;
  return query
  with due as (
    select s.id from public.submissions s
    where s.state = 'checking'
      and ((s.cap = 'queued' and (s.cap_after is null or s.cap_after <= now()))
        or (s.cap = 'claimed' and (s.cap_lease < now()
          or exists (select 1 from public.capture_workers cw where cw.id = s.cap_worker and cw.seen_at < now() - interval '30 seconds'))))
    order by s.pressed_at
    limit least(n, 8)
    for update of s skip locked
  )
  update public.submissions s
     set cap = 'claimed', cap_worker = w, cap_lease = now() + make_interval(secs => lease_s), cap_tries = s.cap_tries + 1, updated_at = now()
    from due where s.id = due.id
  returning s.id, coalesce(nullif(s.input->>'demo', ''), s.draft->>'url'), s.city, s.cap_tries;
end $$;
revoke all on function public.claim_captures(text, int, int) from public, anon, authenticated;
grant execute on function public.claim_captures(text, int, int) to service_role;
