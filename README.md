# Supabase Builder Day

The site for Supabase Builder Day: fourteen in-person hackathons on 10 December 2026, each city starting at its own Luma event's time. In each city people build for 90 minutes and vote while they build. The counts stay hidden for the first 60 minutes; from then on they show live and the scouts vote too (10 votes each, worth 5). Everything closes at 90. The top 3 in each city go to the final, first place wins the city, and the Supabase team picks the global 1st, 2nd and 3rd. The prizes are in `lib/prizes.ts`.

A Next.js app (App Router, TypeScript). With the Supabase variables set it runs on the backend in `supabase/`; without them every page draws seeded sample data. `DEVELOPMENT.md` says which database to work against (the local stack or the cloud project) and how a migration reaches the cloud.

## Run it

```bash
npm install
npm run dev
```

Then open `http://localhost:4320/`. With no `.env.local` the pages draw sample data and nothing is saved.

Before a change goes in, all three must pass:

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm run build
```

## Try it on your machine with data

This runs the whole site on a local Supabase stack with made-up builders, entries, votes and scouts, and a stand-in for the supabase.com sign-in. You need Docker running.

1. Start the local stack and load the database (migrations, then `supabase/seed.sql`):

   ```bash
   npx supabase start
   ```

   ```bash
   npx supabase db reset
   ```

2. Make `.env.local` (git ignores it). Take the URL, anon key and service role key from `npx supabase status`:

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   SUPABASE_SERVICE_ROLE_KEY=<service role key>
   HACKDAY_KEY_SECRET=<any long random string>
   # the stand-in sign-in at /dev/sign-in (never in production)
   HACKDAY_FAKE_SUPABASE=1
   NEXT_PUBLIC_FAKE_SUPABASE=1
   # every GitHub repository reads as public and new, so test entries pass the checks
   HACKDAY_FAKE_GITHUB=1
   # emails print in the dev server's log instead of being sent
   HACKDAY_DEV_MAIL=1
   ```

3. Put the day at a moment, then start the site:

   ```bash
   node supabase/scripts/day-seed.mjs mix
   ```

   ```bash
   npm run dev
   ```

The seed script only runs against the local stack. Run it again whenever you like; it clears what it made before. The moments:

| Command | What you see |
|---|---|
| `day-seed.mjs before` | No city has started. The home counts down to the first. |
| `day-seed.mjs mix` | Three cities closed long ago, one just closed, three building (72, 48 and 15 minutes in), the rest still to come. |
| `day-seed.mjs done` | Every city closed, waiting on the global pick. |
| `day-seed.mjs picked` | Every city closed and the global 1st to 3rd published. |

Add `city=minute` to move one city: minutes since its building started, or minutes until it starts when negative.

| Example | London is |
|---|---|
| `london=-10` | Starting in 10 minutes |
| `london=30` | Building, counts hidden |
| `london=62` | Counts just shown, scouts voting |
| `london=86` | In its last minutes |
| `london=120` | Closed, with its top 3 |

The pages keep each day snapshot for up to a minute, so a reload may show the old moment for a few seconds. The desk updates at once.

### Signing in

Press Sign in on any page. On this machine it opens `/dev/sign-in` instead of supabase.com: type any email and you are signed in as that person. Useful ones after the seed:

| Email | Who |
|---|---|
| `bd.admin@hackday.test` | Super admin: every place on the desk (`/desk`) |
| `bd.host.london@hackday.test` | London's host: check-in, entries, the stage and its remote |
| `bd.london.scout0@hackday.test` | A London scout (once London is past minute 60) |
| `bd.london.0@hackday.test` | A London builder, checked in, with an entry |
| any new address | A visitor: can vote and react, not submit |

Any `@supabase.io` or `@supabase.com` address is a super admin too. To submit as someone new, sign in, then check them in from London's Check-in tab on the desk (add them there first if they are not on the list).

## Pages

| Route | What it is |
|---|---|
| `/` | Before the day: the preview, with the city wheel, how it works, the prizes and Register for each city on Luma. On the day: the home, with the cities on air, the ledger of the standings and the final. |
| `/city/<id>` | One city on the day: its clock, the vote chart, the ranking, and Submit while it builds. `london`, `seoul`, `new-york` and the rest, as in `lib/day-data.ts`. |
| `/city/<id>/p/<slug>` | The city page with that project open in its sheet, with its own share image. |
| `/city/<id>/stage` | The room's screen. The host drives it from the desk or the phone remote. |
| `/desk` | The desk: places, guests, check-in, entries and their checks, the stage, the final, switches. Needs a host, scout or admin. |

Every real page takes `?admin`: a panel with the moments, the clock, the look and Save. Save writes `saved/*.config.json` on the dev server only; on a deployed site it copies the config to the clipboard.

## Seeing every state without the backend

With no Supabase variables, the pages draw sample data at any moment you ask for in the address:

| Parameter | Values |
|---|---|
| `moment` on the home | `announced`, `first`, `mid`, `closed`, `picked`, `archived` |
| `moment` on a city page | `before`, `build`, `vote`, `last`, `closed`, `picked` |
| `m` | A minute of the day, in UTC minutes from midnight on the day |
| `still` | `1` stops the clock |
| `worst` | `1` draws the stress content: long names, a city with no entries |
| `admin` | Shows the panel |
| `city` on the preview | `0` to `13`: the city the wheel opens on |

The home and every city page read one model, so they must agree. This checks three cities at three moments (top 3, vote counts, scout votes):

```bash
node tools/agree.mjs
```

## How styles are written

Tailwind CSS 4, set up in CSS (`app/globals.css`, through `postcss.config.mjs`). The default theme is cleared: the only colours, sizes, curves and durations are the site's own tokens, so `bg-ground`, `text-ink-2`, `text-label`, `tracking-d72`, `duration-panel` and `ease-move` all read `globals.css`, and a class like `bg-blue-500` does not exist.

- Write utilities in the markup. Use `clsx` for classes that depend on state, and name a class string that recurs as a constant next to the component that owns it.
- `phone:` and `tablet:` are container queries on the page frame (`FRAME` in `components/shared/page-parts.tsx`); `phone-window:` is the window, for sheets outside the frame. `hover:` only fires on a fine pointer.
- Plain CSS stays where utilities would be hard to read: grid templates driven by custom properties, `:has()` and sibling selectors, keyframes, `::backdrop`, hatching, dialog shells, controls with many states, and class names that scripts read. Keep it short, next to its area, inside `@layer components`, and on the same tokens.
- Each property of an element comes from one place: utilities or that CSS, never both.

## Layout of the repository

| Path | Holds |
|---|---|
| `app/` | Routes only: the home, `city/[city]`, `api/save`, the layout and `globals.css` (every design token, and the Tailwind theme that reads them). |
| `components/day/` | The home and the city page on the day (`day-home.tsx`, `day-city.tsx`), their parts, the ranking pictures and views, and the drawings of how it works and the prizes (`scope.ts`, `tube.tsx`, `explain.tsx`). |
| `components/preview/` | The preview home: the wheel's facts and the sheet. |
| `components/admin/` | The `?admin` panel: knobs, moments, Save and the contrast meter. |
| `components/home/` | Parts of the earlier home that the day pages still draw (the final, the prize names). Styles are utilities in the markup; its CSS (`day.css`, `sheet.css`) holds only what utilities cannot say well. |
| `components/forms/` | Sign-in, submit, voting email, remind me, share. `store.ts` is the one place the browser storage lives, so an API can replace it. |
| `components/seal/`, `components/pictures/`, `components/ground/`, `components/shared/` | Seals, project pictures, the ground set before first paint, the parts both pages draw (`page-parts.tsx`) and every view transition (`view-transitions.css`). |
| `components/wheel/` | The city wheel: the engine (the turning names, the picture, the loop that stops at rest and when hidden), the glass pass in WebGL with a flat fallback, the click sound and the mark. |
| `components/screen/` | The screen kit: the lines, grain and corners as fixed layers, the lines and colour edges on big type, table cells, and one canvas that draws every small globe on a page. Also the state chips and the change flash. |
| `components/board/` | The parts of the day pages: the header row, the announcement line, split-flap text, the segment countdown, test cards, the boarding pass, the bug, the globe as the day's clock, the day's clock store, and `day-model.ts`, which reads the home's and a city's world for them. Their look comes from `saved/parts.config.json`. |
| `lib/` | Plain typed modules with no React: the clock, the sample data, the home and city models, the palette, the seal drawing, the form checks. |
| `lib/palette.ts` | The three grounds, written once as OKLCH. |
| `lib/day-data.ts`, `lib/data.ts` | The sample data: cities, schedules, projects, arrivals, votes, scout votes, the top 3, past events, questions. |
| `lib/wire.ts` | The wire: the day's events (a city opens, entry milestones, lead changes, entries close, finalists, the pick), each with a minute and one sentence, and the live sentence. |
| `lib/prizes.ts` | The prizes: the city prize for each first place, and the global 1st to 3rd. |
| `lib/pictures.ts` | Draws the sample project pictures. One function returns a project's picture URL, so real image URLs can replace it. |
| `saved/` | The saved configs the pages read. |
| `proxy.ts` | Sends the old `/city.html?city=` address to `/city/<id>`. |
| `tools/bake-land.mjs` | Draws the land of the wheel's globe once, from the study's land points, into `public/wheel/land.png`. |
| `DESIGN.md` | The idea, the rules and the tokens. Read it before changing how anything looks or moves. |

## Not real yet

- **Without the backend**, projects, votes, scout votes and pictures are generated from a seed. With it, hosts and scouts are added at the desk (`/desk`).
- **Venues.** The Luma events give only the city, so no venue is named yet.
- **The Supabase mark** in the masthead is a redrawn stand-in. Replace it with the official asset.
- **Past hackathons** list three events and no winners.
