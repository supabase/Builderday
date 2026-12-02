-- The host's notes on each place's scenes were written with the deck, before the room code went, sign-in moved to a
-- Supabase account, voting moved into the one block and the prizes grew to three places. Notes still word for word
-- as written then take today's wording; a note a host has changed is left as it is.
update public.scenes set notes = 'On while people arrive. Builders sign in with their Supabase account and a host checks them in at the door; that unlocks Submit. Someone not on the list is added on the desk first. Anyone signed in can vote.'
  where kind = 'doors' and notes in ('On while people arrive. Builders sign in with their Supabase account; a host checks them in at the door, and that unlocks Submit. Someone not on the list: send them to the host at the desk to be added. Anyone can still vote with an email.', 'On while people arrive. Builders sign in with the email they gave Luma and the room code on the wall; that unlocks Submit. Someone not on the list cannot submit with the code: send them to the host at the desk to be added. Anyone can still vote with an email.');
update public.scenes set notes = 'One rule per press. The last press sets the two apart: submitting needs a place on the Luma list and a check-in at the door; voting is open to anyone signed in.'
  where kind = 'rules' and notes = 'One rule per press. The last press sets the two apart: submitting needs the Luma email and the room code; voting is open to anyone with an email.';
update public.scenes set notes = 'The editor line, then the web. Both need a check-in at the door before Submit works. Not on the list: a host adds them on the desk; they can vote meanwhile.'
  where kind = 'submit' and notes = 'Your editor first, then the web. Both need the email from Luma and the room code before Submit works. Not on the list: the host at the desk adds them; they can vote meanwhile.';
update public.scenes set notes = 'Voting runs with building, from the start to the close. The counts are hidden until minute 60, then judges vote too. Read the top out from then on.'
  where kind = 'voting' and notes in ('Voting runs from the start of building. Anyone can vote with an email, confirmed once. Read the top out now and then.');
update public.scenes set notes = 'Start the clock from here. Add minutes if the room needs them. The counts show from minute 60: put the chart up then.'
  where kind = 'building' and notes = 'Start the clock from here. Add minutes if the room needs them. Show the ranking when the room is ready for it.';
update public.scenes set notes = 'First the city prize, then the global 1st, 2nd and 3rd.'
  where kind = 'prizes' and notes = 'First the city prize, then the pick.';
update public.scenes set notes = 'Where to watch the final. The cities fill in as they finish.'
  where kind = 'final' and notes = 'Where to watch the final. The ten cities fill in as they finish.';
