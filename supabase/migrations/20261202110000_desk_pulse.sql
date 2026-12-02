-- The desk hears changes as they happen. A change to a place's guests, entries, votes, checks or clock sends one
-- short message on the public Realtime topic `desk:<city>`. The message says only which table moved, never a row:
-- the desk reads the new state through its own route, with the person's role checked there. The desk still reads
-- every few seconds as a net, so a lost message costs a few seconds, never a wrong screen.

create or replace function public.desk_pulse() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c text;
begin
  if tg_table_name = 'cities' then
    c := coalesce(new.id, old.id);
  elsif tg_table_name = 'entry_checks' then
    select e.city into c from public.entries e where e.id = coalesce(new.entry, old.entry);
  else
    c := coalesce(new.city, old.city);
  end if;
  if c is not null then
    begin
      perform realtime.send(jsonb_build_object('t', tg_table_name), 'change', 'desk:' || c, false);
    exception when others then
      null;  -- a message that cannot be sent never stops the change itself
    end;
  end if;
  return null;
end $$;

revoke all on function public.desk_pulse() from public, anon, authenticated;

create trigger passes_desk_pulse after insert or update or delete on public.passes for each row execute function public.desk_pulse();
create trigger entries_desk_pulse after insert or update or delete on public.entries for each row execute function public.desk_pulse();
create trigger tally_desk_pulse after insert or update or delete on public.tally for each row execute function public.desk_pulse();
create trigger entry_checks_desk_pulse after insert or update or delete on public.entry_checks for each row execute function public.desk_pulse();
create trigger cities_desk_pulse after update on public.cities for each row execute function public.desk_pulse();
