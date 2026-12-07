# Scouts

2026-12-07. For Builder Day, 10 December 2026.

## Why

The FAQ says a few invited people in each city, the scouts, vote like everyone else but each of their votes is worth
5 points. They make sure the best projects reach the top 3, whoever built them. Nobody knows who they are.

## Goals

- A scout votes on the public city page, with the same buttons, rules and clock as everyone. Nothing on screen tells
  them or anyone else apart. The platform adds the scout weight (5) per scout vote instead of 1.
- Admins add and remove scouts at the desk (People), per city or for the whole event. Hosts name the scouts of their
  own place in a Scouts tab (added 2026-12-07): about one for every 10 people on the guest list, shown as a guide,
  never enforced.
- Every voter, scouts included, has 10 votes per city, one per project (FAQ). Builders still cannot vote for their
  own project; the FAQ is updated to say so.

## Non-goals

- Any change to judges: their role, voting, desk screens, Format settings and copy stay as they are.
- Allowing a vote for your own project.
- Copy about who votes. Separate change.

## Anti-goals

- Anything public that reveals who is a scout or how many points came from scouts: no "from scouts" split in the tally,
  the snapshot, the stage or the desk entries list.
- A scout needing the desk. Opening the desk in the room would give them away.

## Approaches

- **A (picked): weight on the vote row.** `votes` gets a `weight` column. `cast_vote` sets it at the press: the
  event's scout weight if the voter is a scout for that city, else 1. The tally trigger adds `n * weight` for public
  votes. Removing a scout later leaves their votes as they were, as with judges today. Simple and cheap under load.
- B: the tally looks up the voter's role each time. Removing a scout changes past votes, and every recount joins
  roles. Rejected.

## Design

Database (one migration):
- `roles.role` allows `scout`. A scout has a city (one place), or none for the whole event.
- `events.scout_weight int not null default 5`, its own setting, separate from `judge_weight`.
- `votes.weight int not null default 1`. `cast_vote` sets it from a new `public.scout_role(who, city)`.
- `tally_votes()`: a public vote adds `n * weight` to `votes`; `judge_votes` stays judges only, unchanged.
  `take_back_vote` removes the same amount (the trigger reads the row's weight).
- Vote cap: `events.vote_budget int` (null: no cap, as today; Builder Day: 10). `cast_vote` counts the person's
  public votes in that city and refuses one past the cap: "You have used your 10 votes in <city>. Take one back to
  vote for this project." Taking a vote back frees it. The count and the insert run under a per-person lock, so two
  quick presses cannot both pass at 9.
- `public.scout_role`, the roles rows and `votes.weight` stay unreadable to anon and builders (privacy test).

App:
- Desk People: Scout as a new role kind ("Votes on the city page like everyone; each vote counts as 5. Nobody sees who
  they are."), with the city picker and no budget field.
- Desk Format: "A scout's vote counts as" next to the judges' settings, and "Votes per person" (empty: no cap).
- City page: "x of 10 votes left" beside the votes the person has given, and the vote button off for an unvoted
  project once none are left (the database refuses it anyway).
- A scout who opens /desk gets no tabs, the same as anyone without a desk role.
- Mail: a scout invitation without the desk link: what a scout does and that they vote on the city page.
- Seed and test run: a few scouts in the sample cities, judges kept.

## Left to the builder

- Exact wording of the scout email and the desk lines, in the repo's voice.

## Risk

The vote function changes three days before the event. Run `supabase test db` and the local day with a scout account
before deploying.
