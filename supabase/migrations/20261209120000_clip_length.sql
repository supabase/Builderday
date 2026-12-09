/* how long a project's scroll clip runs, in ms (frames at 60 a second), written by the page readers with the clip.
   The stage's Auto holds each project on the wall for one play of its clip, so it needs the length from the data:
   the wall, the projector's copy and the remote work out what is on air apart and must agree. Null: a clip made
   before this, or none. */
alter table public.entries add column if not exists clip_ms integer check (clip_ms is null or clip_ms between 0 and 600000);
