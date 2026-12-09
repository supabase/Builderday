-- "What Supabase is" and "The site" go (owner, 2026-12-09): the platform tour's slides say both, and they have been
-- hidden in every deck since 20261208140000. A stage showing one of them moves to the question "What is Supabase?"
-- (the slide after it) first, so no wall drops back to Doors.
update public.stage st set scene = q.id, step = 0
from public.scenes old, public.scenes q
where st.scene = old.id and old.kind in ('supabase', 'tour')
  and q.city = old.city and q.kind = 'question';

delete from public.scenes where kind in ('supabase', 'tour');
