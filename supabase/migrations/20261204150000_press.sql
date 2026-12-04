-- The press in two calls. When a room of hundreds presses Submit in the same minute, every call to the database waits
-- its turn at the API, so the press asks once for everything it needs to decide (press_facts) and once to write what
-- it decided (press_write). The rules and their wording stay in the server's code; these only read and write.

-- the person behind a sign-in (or named, for the editor server), their place on the event's list, their entry, its city (or the list's), the event's
-- check-in switch, and one hit on the submit allowance
create or replace function public.press_facts(uid uuid, pid uuid, ev text, rate_max int, rate_win int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.people; pa public.passes; e record; c public.cities; room boolean; ok_rate boolean := true;
begin
  if uid is not null then select * into p from public.people where auth_user = uid; else select * into p from public.people where id = pid; end if;
  if p.id is null then return jsonb_build_object('person', null); end if;
  if rate_max > 0 then ok_rate := public.rate_hit('entry:' || p.id::text, rate_max, rate_win); end if;
  select * into pa from public.passes where event = ev and person = p.id;
  select id, city, held_at into e from public.entries where owner = p.id and event = ev;
  select * into c from public.cities where id = coalesce(e.city, pa.city);
  select room_code into room from public.events where id = ev;
  return jsonb_build_object(
    'person', jsonb_build_object('id', p.id, 'email', p.email, 'name', p.name, 'auth_user', p.auth_user),
    'rate_ok', ok_rate,
    'pass', case when pa.id is null then null else to_jsonb(pa) end,
    'entry', case when e.id is null then null else jsonb_build_object('id', e.id, 'city', e.city, 'held_at', e.held_at) end,
    'city', case when c.id is null then null else to_jsonb(c) end,
    'room_code', coalesce(room, true));
end $$;
revoke all on function public.press_facts(uuid, uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.press_facts(uuid, uuid, text, int, int) to service_role;

-- the write: the entry when the person has none (held until its checks are done), the submission, and the entry as
-- the person's own page shows it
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
  insert into public.submissions (event, city, person, entry, first, pressed_at, input, steps)
  values (ev, press_write.city, person, eid, (sub->>'first')::boolean, (sub->>'pressed_at')::timestamptz, sub->'input', sub->'steps')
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
