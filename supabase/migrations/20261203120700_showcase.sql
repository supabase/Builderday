-- Places whose deck was made before "What was built" joined it have no showcase scene, and a host can only add their
-- own kinds (speaker, words, link, product), so it could never be turned on there. Each such place gets it, hidden as
-- in every new deck, straight after Voting.
with need as (
  select v.city, v.position from public.scenes v
  where v.kind = 'voting' and not exists (select 1 from public.scenes s where s.city = v.city and s.kind = 'showcase')
)
update public.scenes s set position = s.position + 1 from need where s.city = need.city and s.position > need.position;

insert into public.scenes (city, position, kind, title, notes, data, hidden)
select v.city, v.position + 1, 'showcase', 'What was built',
  'Off by default. The entries in turn, one a board tick: picture, name, who built it, the pitch. Leave it on while people vote or eat.', '{}'::jsonb, true
from public.scenes v
where v.kind = 'voting' and not exists (select 1 from public.scenes s where s.city = v.city and s.kind = 'showcase');
