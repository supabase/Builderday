-- A submit shown within a minute, even when a room presses at once.
-- 1. The page is queued for a reader at the press itself (press_write takes the capture's state), so the browser runs
--    beside the link, GitHub and key steps instead of after them.
-- 2. A reader's result is kept in its own column (cap_out) and never written over the steps or the draft, so the run
--    and the reader can finish in either order.
-- 3. Every change to a submission stamps updated_at, so each server can follow all of them with one read a second
--    (the sheets' status answers come from that, not one database call per sheet).

alter table public.submissions add column if not exists cap_out jsonb;

create or replace function public.submissions_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists submissions_touch on public.submissions;
create trigger submissions_touch before update on public.submissions for each row execute function public.submissions_touch();
create index if not exists submissions_updated on public.submissions (updated_at);

-- the press's facts, now with what the entry was read from last (a resubmit of the same link reuses that reading)
create or replace function public.press_facts(uid uuid, pid uuid, ev text, rate_max int, rate_win int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.people; pa public.passes; e record; c public.cities; room boolean; ok_rate boolean := true;
begin
  if uid is not null then select * into p from public.people where auth_user = uid; else select * into p from public.people where id = pid; end if;
  if p.id is null then return jsonb_build_object('person', null); end if;
  if rate_max > 0 then ok_rate := public.rate_hit('entry:' || p.id::text, rate_max, rate_win); end if;
  select * into pa from public.passes where event = ev and person = p.id;
  select id, city, held_at, url, capture, captured_at into e from public.entries where owner = p.id and event = ev;
  select * into c from public.cities where id = coalesce(e.city, pa.city);
  select room_code into room from public.events where id = ev;
  return jsonb_build_object(
    'person', jsonb_build_object('id', p.id, 'email', p.email, 'name', p.name, 'auth_user', p.auth_user),
    'rate_ok', ok_rate,
    'pass', case when pa.id is null then null else to_jsonb(pa) end,
    'entry', case when e.id is null then null else jsonb_build_object('id', e.id, 'city', e.city, 'held_at', e.held_at, 'url', e.url, 'capture', e.capture, 'captured_at', e.captured_at) end,
    'city', case when c.id is null then null else to_jsonb(c) end,
    'room_code', coalesce(room, true));
end $$;
revoke all on function public.press_facts(uuid, uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.press_facts(uuid, uuid, text, int, int) to service_role;

-- the write, with the capture queued when the press says so (sub.cap)
create or replace function public.press_write(person uuid, city text, ev text, entry uuid, fresh jsonb, name text, sub jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare eid uuid := entry; s public.submissions; out jsonb;
begin
  if name is not null then update public.people set name = press_write.name where id = person and people.name is null; end if;
  if eid is null then
    begin
      insert into public.entries (city, owner, slug, name, url, repo, via, held_at)
      values (press_write.city, person, fresh->>'slug', 'New project', fresh->>'url', nullif(fresh->>'repo', ''), fresh->>'via', now())
      returning id into eid;
    exception when unique_violation then
      select id into eid from public.entries where owner = person and event = ev;
    end;
  end if;
  if eid is null then return jsonb_build_object('error', 'no entry'); end if;
  insert into public.submissions (event, city, person, entry, first, pressed_at, input, steps, cap)
  values (ev, press_write.city, person, eid, (sub->>'first')::boolean, (sub->>'pressed_at')::timestamptz, sub->'input', sub->'steps', coalesce(sub->>'cap', 'none'))
  returning * into s;
  select to_jsonb(en) || jsonb_build_object(
      'cities', (select jsonb_build_object('name', ci.name, 'build_end', ci.build_end, 'planned_start', ci.planned_start, 'build_min', ci.build_min) from public.cities ci where ci.id = en.city),
      'people', (select jsonb_build_object('name', pe.name) from public.people pe where pe.id = en.owner),
      'entry_checks', (select jsonb_build_object('score', k.score, 'signals', k.signals, 'review', k.review, 'review_note', k.review_note, 'builder_note', k.builder_note) from public.entry_checks k where k.entry = en.id))
    into out from public.entries en where en.id = eid;
  return jsonb_build_object('submission', to_jsonb(s), 'entry', out);
end $$;
revoke all on function public.press_write(uuid, text, text, uuid, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.press_write(uuid, text, text, uuid, jsonb, text, jsonb) to service_role;

-- a page is queued at the press, before the run has written the draft: the reader is given the link that was sent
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
  returning s.id, coalesce(nullif(s.input->>'demo', ''), s.draft->>'url'), s.city, s.cap_tries;
end $$;
revoke all on function public.claim_captures(text, int, int) from public, anon, authenticated;
grant execute on function public.claim_captures(text, int, int) to service_role;
