-- Building and voting are one 90-minute block, so the stage shows them as one scene: Live (the building scene, renamed).
-- The voting scene goes (the wall no longer draws it); a wall that was on it moves to its city's Live scene.
update public.stage st set scene = b.id
  from public.scenes v, public.scenes b
  where st.scene = v.id and v.kind = 'voting' and b.city = v.city and b.kind = 'building';
update public.scenes set title = 'Live', notes = 'Start the clock from here. Building and voting run together for the whole block; the counts are hidden until minute 60, then show live and judges vote. Add minutes if the room needs them. Read the top out from minute 60.'
  where kind = 'building' and title = 'Building';
delete from public.scenes where kind = 'voting';
