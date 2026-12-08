-- The deck's new order (the day first, then the toolkit, then build): in decks made before, the prizes and How it works
-- move to just before "What Supabase is", so the room hears what it can win and how the 90 minutes run before the
-- platform tour; and "What Supabase is" is hidden, since the tour's chapters straight after it say the same (scenes are
-- never deleted: a host can bring it back from the deck editor). A deck where the two already come first is left as it
-- is, so running this twice changes nothing. Runs after 20261208140000_tour_chapters.

-- room to move: every position in a deck with "What Supabase is" times ten
update public.scenes set position = position * 10
where city in (select city from public.scenes where kind = 'supabase');

-- the prizes, then How it works, just before "What Supabase is", when they come after it
update public.scenes x set position = s.p - (case x.kind when 'prizes' then 2 else 1 end)
from (select distinct on (city) city, position as p from public.scenes where kind = 'supabase' order by city, position) s
where x.city = s.city and x.kind in ('prizes', 'how') and x.position > s.p;

-- back to 1, 2, 3 in each deck, the order kept
update public.scenes x set position = r.n
from (select id, row_number() over (partition by city order by position, id) as n from public.scenes) r
where x.id = r.id and x.position <> r.n;

update public.scenes set hidden = true where kind = 'supabase';

-- the tour's titles in plain English (lib/tour/content.ts), on the desk too; only where a host kept the old title
update public.scenes set title = n.title
from (values
  ('whats-supabase', 'Tour: Every app needs a handful of things behind it', 'Tour: Every app needs a few services behind it'),
  ('auth', 'Tour: Identity is a row away', 'Tour: Each person sees only their rows'),
  ('storage', 'Tour: Files under the same rules', 'Tour: Files follow the same rules'),
  ('functions', 'Tour: Your integration tier, next to the data', 'Tour: Your own code, next to your data'),
  ('realtime', 'Tour: Two people, one state', 'Tour: Two people, one live board'),
  ('vector', 'Tour: Search that understands meaning', 'Tour: Search by meaning, not by words')
) as n(chapter, old, title)
where public.scenes.kind = 'chapter' and public.scenes.data->>'chapter' = n.chapter and public.scenes.title = n.old;
