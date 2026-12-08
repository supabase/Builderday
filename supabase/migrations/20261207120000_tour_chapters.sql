-- The platform tour's chapters as slides (components/tour, lib/tour/slides.ts). New decks get them from defaultDeck;
-- decks made before have none, and a host can only add their own kinds, so each such place gets the twelve chapters
-- straight after its "Platform tour" scene, in order and shown. A place with no tour scene, or with chapters already,
-- is left alone. The wording here must match lib/tour/slides.ts (TOUR_SLIDES) and lib/tour/content.ts.
with ch(n, chapter, title, notes) as (
  values
    (1, 'whats-supabase', 'Tour: Every app needs a handful of things behind it', 'Six services to wire up, each with its own console and someone who has to know it. One press per step.'),
    (11, 'opener', 'Tour: Supabase by the numbers', 'Weekend projects and public companies run on the same open-source core.'),
    (2, 'database', 'Tour: Your database is the API', 'One CREATE TABLE. Count what exists the moment it lands.'),
    (3, 'auth', 'Tour: Identity is a row away', 'Two customers, one policy. Sign in as the other one and watch the rows follow the token.'),
    (4, 'auth-rows', 'Tour: Same table, different rows', 'Three people select from one notes table. The policy decides what each gets back.'),
    (5, 'storage', 'Tour: Files under the same rules', 'Drop a file in and watch two things happen: a signed URL renders it back, and a new row appears in storage.objects.'),
    (6, 'functions', 'Tour: Your integration tier, next to the data', 'The browser can''t hold your API keys or your CRM credentials. This function can: secrets stay server-side, and the result lands in Postgres.'),
    (7, 'realtime', 'Tour: Two people, one state', 'Both panes hold a live websocket to the same channel. Drag an order in Dana''s pane; it moves in Mira''s before your cursor settles. One press per step.'),
    (8, 'vector', 'Tour: Search that understands meaning', 'Read the query aloud, then read the winning result. They share no words — that is the whole demonstration.'),
    (9, 'platform', 'Tour: This presentation is a Supabase app', 'Everything you''ve watched for the last twenty minutes has been running on the platform it describes.'),
    (10, 'composition', 'Tour: Six products, one database', 'Let''s assemble everything you''ve seen into a single request.'),
    (12, 'customers', 'Tour: Who builds on Supabase', 'Weekend projects and public companies run on the same open-source core.')
), need as (
  select t.city, t.position from public.scenes t
  where t.kind = 'tour' and not exists (select 1 from public.scenes s where s.city = t.city and s.kind = 'chapter')
), shifted as (
  update public.scenes s set position = s.position + 12 from need where s.city = need.city and s.position > need.position
  returning s.id
)
insert into public.scenes (city, position, kind, title, notes, data, hidden)
select need.city, need.position + ch.n, 'chapter', ch.title, ch.notes, jsonb_build_object('chapter', ch.chapter), false
from need cross join ch
where (select count(*) from shifted) >= 0;

-- The wall's own "A handful of things" says what the tour's first slide says: hidden, not deleted (scenes are never
-- deleted), so a host can bring it back from the deck editor.
update public.scenes set hidden = true where kind = 'needs';

update public.scenes set title = 'What is Supabase?' where kind = 'question' and title = 'What is a backend?';

-- The "Platform tour / On the next tab" card: the tour now runs as slides in the deck, so it is hidden (not deleted).
update public.scenes set hidden = true where kind = 'tour';
