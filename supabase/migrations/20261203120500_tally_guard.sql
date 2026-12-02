-- Deleting an entry with votes (or a person, whose entry and votes go with them) failed again: the vote rules rewrote
-- the tally trigger without the check that its entry still exists, so the cascade's vote deletes updated the tally of
-- an entry already gone and the delete failed on the tally's foreign key. The check comes first, before the judge's
-- weight is looked up for an entry that is no longer there.
create or replace function public.tally_votes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  e uuid := coalesce(new.entry, old.entry);
  w int;
  d int;
  dj int;
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.entries where id = e) then return null; end if;
  w := case when coalesce(new.kind, old.kind) = 'judge' then coalesce(public.judge_weight_of(e), 1) else 1 end;
  d := w * (coalesce(case when tg_op = 'DELETE' then 0 else new.n end, 0) - coalesce(case when tg_op = 'INSERT' then 0 else old.n end, 0));
  dj := case when coalesce(new.kind, old.kind) = 'judge' then d else 0 end;
  if d = 0 then return null; end if;
  update public.tally t set
    votes = t.votes + d,
    judge_votes = t.judge_votes + dj,
    reached_at = case when d > 0 then now()
      else coalesce((select max(v.created_at) from public.votes v where v.entry = e and v.n > 0), t.reached_at) end
  where t.entry = e;
  return null;
end $$;
