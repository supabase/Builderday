-- The founders' intro message on the stage (owner, 2026-12-08): a slide right after Doors in every city's deck, before
-- Welcome, fixed there like both. It plays one video, with captions in the city's language: Spanish in Rosario, Santiago,
-- Manta, San Salvador and Mexico City, French in Nouakchott, English everywhere else. A host can change it on the desk.
-- The videos (1080p, about 45 MB each) are in their own public bucket; supabase/scripts/upload-intro-video.mjs puts
-- them there. They are never in the repo.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stage-video', 'stage-video', true, 104857600, array['video/mp4'])
on conflict (id) do nothing;

-- make room after Doors, then put the slide there (only in decks that have no video yet)
update public.scenes s set position = s.position + 1
  from public.scenes w
  where w.city = s.city and w.kind = 'doors' and s.position > w.position
    and not exists (select 1 from public.scenes x where x.city = s.city and x.kind = 'video');
insert into public.scenes (city, position, kind, title, data, notes, event)
  select w.city, w.position + 1, 'video', 'A message from the founders',
    jsonb_build_object('lang', case when w.city in ('rosario', 'santiago', 'manta', 'san-salvador', 'mexico-city') then 'es'
      when w.city = 'nouakchott' then 'fr' else 'en' end),
    'Paul Copplestone and Ant Wilson, Supabase’s founders, say hello. Two minutes, with sound. It plays on its own when the slide comes up; press Next when it ends.', true
  from public.scenes w
  where w.kind = 'doors' and not exists (select 1 from public.scenes x where x.city = w.city and x.kind = 'video');
