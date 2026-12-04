-- The deck's new order (owner, 2026-12-04): what Supabase is comes first, as one scene (the question, one product a
-- press, the whole project), then Prototype to Petabyte, then How it works (the block on its timeline, then the rules),
-- the prizes, the site tour, submitting, questions, Live and the end. The old Supabase and rules slides fold in.
-- Also: the place's partners on the stage's foot band, and a bucket for what the desk uploads (speaker pictures, logos).

-- partners: [{ "name": "DevKorea", "logo": "/stage/partners/devkorea.svg", "h": 40 }, …] in the order the band shows them,
-- each logo in its own colours (none recoloured on the wall), h its height beside Supabase's 40 px lockup; empty:
-- Supabase alone
alter table public.cities add column if not exists partners jsonb not null default '[]'::jsonb;
alter table public.cities drop column if exists partner_name, drop column if exists partner_logo;
-- the partners on the manager's city covers (Figma, 2026-12-04)
update public.cities set partners = v.p from (values
  ('seoul', '[{"name":"DevKorea","h":40,"logo":"/stage/partners/devkorea.svg"},{"name":"AB180","h":26,"logo":"/stage/partners/ab180.png"}]'::jsonb),
  ('nouakchott', '[{"name":"WeWeb","h":34,"logo":"/stage/partners/weweb.svg"}]'::jsonb),
  ('austin', '[{"name":"Dreambase","h":21,"logo":"/stage/partners/dreambase.svg"},{"name":"Antler","h":29,"logo":"/stage/partners/antler.svg"}]'::jsonb),
  ('mexico-city', '[{"name":"Claude","h":31,"logo":"/stage/partners/claude.svg"}]'::jsonb)
) as v(id, p) where cities.id = v.id and cities.partners = '[]'::jsonb;

-- uploads from the desk: public to read (the stage shows them), written only by the server after a host's check
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stage', 'stage', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

-- a Supabase tour and How it works where the old scenes were
insert into public.scenes (city, position, kind, title, notes, event)
  select q.city, q.position, 'supabase', 'What Supabase is', 'Ask the question, let it sit, then one product a press. Each shows this event''s own data.', true
  from public.scenes q where q.kind = 'question'
    and not exists (select 1 from public.scenes x where x.city = q.city and x.kind = 'supabase');
insert into public.scenes (city, position, kind, title, notes, event)
  select d.city, d.position, 'how', 'How it works', 'One beat a press: build, vote, the counts at 60, the close at 90. Then the rules.', true
  from public.scenes d where d.kind = 'deadline'
    and not exists (select 1 from public.scenes x where x.city = d.city and x.kind = 'how');

-- a wall on a slide that goes moves to what replaced it
update public.stage st set scene = n.id, step = 0
  from public.scenes o, public.scenes n
  where st.scene = o.id and n.city = o.city
    and ((o.kind in ('question', 'needs', 'say') and n.kind = 'supabase') or (o.kind in ('deadline', 'rules') and n.kind = 'how'));
delete from public.scenes where kind in ('question', 'needs', 'say', 'deadline', 'rules');

update public.scenes set title = 'The site', notes = 'The city page, live. One part a press.' where kind = 'tour';
update public.scenes set notes = 'On while people arrive. A host checks each builder in at the door; that unlocks Submit. Someone not on the list is added on the desk first.' where kind = 'doors';

-- the order: the host's own slides keep their place among themselves, after the welcome
with ranked as (
  select id, row_number() over (partition by city order by
    case kind when 'doors' then 1 when 'welcome' then 2 when 'speaker' then 3 when 'words' then 3 when 'link' then 3 when 'product' then 3
      when 'supabase' then 4 when 'line' then 5 when 'how' then 6 when 'prizes' then 7 when 'tour' then 8 when 'submit' then 9
      when 'questions' then 10 when 'building' then 11 when 'showcase' then 12 when 'top3' then 13 when 'final' then 14 else 15 end,
    position) as n
  from public.scenes)
update public.scenes s set position = ranked.n from ranked where s.id = ranked.id;
