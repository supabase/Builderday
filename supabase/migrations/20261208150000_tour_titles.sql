-- The tour's titles in plain English (lib/tour/content.ts), on decks made before: the desk shows a chapter by its scene
-- title, so the five that changed are renamed, only where a host kept the old one. The deck's order and which scenes are
-- hidden come from 20261208140000_tour_chapters. Running this twice changes nothing.
update public.scenes set title = n.title
from (values
  ('whats-supabase', 'Tour: Every app needs a handful of things behind it', 'Tour: Every app needs a few services behind it'),
  ('auth', 'Tour: Identity is a row away', 'Tour: Only the owner can change a row'),
  ('storage', 'Tour: Files under the same rules', 'Tour: Files follow the same rules'),
  ('functions', 'Tour: Your integration tier, next to the data', 'Tour: Your own code, next to your data'),
  ('realtime', 'Tour: Two people, one state', 'Tour: Two people, one live board'),
  ('vector', 'Tour: Search that understands meaning', 'Tour: Search by meaning, not by words')
) as n(chapter, old, title)
where public.scenes.kind = 'chapter' and public.scenes.data->>'chapter' = n.chapter and public.scenes.title = n.old;
