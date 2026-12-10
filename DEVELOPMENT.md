# Developing against Supabase

How the site uses its Supabase backend, and which database to point at when. `README.md` has the first run; this is everything after it.

## The short answer

**Work on the local stack.** Every change, every test script and every seed runs there. Point at the cloud project only to read real data, to check one of the deployed sites, or to push a migration that has been reviewed. Nothing you do locally can reach the cloud by accident: the scripts in `supabase/scripts/` refuse any address that is not on your machine.

## Where the data can live

| Mode | When `.env.local` has | What you get |
|---|---|---|
| No backend | No `NEXT_PUBLIC_SUPABASE_URL` | Every page draws seeded sample data. Nothing is saved. Good for layout and motion work. |
| Local stack | `http://127.0.0.1:55421` | The real site on a Supabase running in Docker: sign-in (through a stand-in), the desk, submits, votes, the stage. Throw it away whenever you like. |
| Cloud project | `https://zwybzivdjwharcvdkzwk.supabase.co` | The project **Builder Day** (region ap-northeast-1, in the `supabase` org). Real people, real entries, real votes. |

### One cloud database, three sites

Production and both run-throughs read and write the same cloud project. They are kept apart by the event each one belongs to (`events.id`), not by separate databases:

| Site | Branch | Event | Places |
|---|---|---|---|
| `supabase.com/builderday` (production) | `main` | `builder-day-2026` | the 14 cities (`london`, `seoul`, …) |
| `supabase.com/builderday/internal` | `internal-run` | `internal-2026` | `internal` |
| `supabase.com/builderday/test` (the test run) | `test-run` | `test-2026` | `test-london`, `test-seoul`, … |

`NEXT_PUBLIC_RUN` (`internal` or `test`, set by `next.config.ts` from the branch name on Vercel) decides which event a build serves. Builder Day's own pages, snapshots and desk read only their own event.

**Every Vercel preview also uses the cloud project.** The Supabase variables are set for Production and Preview alike, so a preview of your branch reads and writes the live database. Do not try out a destructive change on a preview; try it locally.

The test run is the safe place to rehearse with real infrastructure. Hosts and admins open it from the desk's **Test run** key, and its places can be reset from its console at `/try`. Nothing in it reaches Builder Day's pages, and it sends no email except a sign-in code someone asks for.

## The local stack

Start it, load it and seed a moment of the day as `README.md` says (`npx supabase start`, `npx supabase db reset`, `node supabase/scripts/day-seed.mjs mix`). The ports come from `supabase/config.toml`:

| Port | What |
|---|---|
| 55421 | The API (`NEXT_PUBLIC_SUPABASE_URL`) |
| 55422 | Postgres |
| 55423 | Studio, to look at the tables |
| 55424 | Mailpit, the mail catcher (set `MAIL_CATCHER_URL=http://127.0.0.1:55424` to read every email there) |

Things that only work, or only differ, on the local stack:

- **Sign-in.** supabase.com's sign-in cannot reach your machine. `HACKDAY_FAKE_SUPABASE=1` and `NEXT_PUBLIC_FAKE_SUPABASE=1` swap it for a stand-in at `/dev/sign-in`, where any email signs in. A production build ignores both.
- **GitHub.** `HACKDAY_FAKE_GITHUB=1` reads every repository as public and made just now, so test entries pass the checks. It is ignored unless the database is on your machine. Leave it off, and set `GITHUB_TOKEN`, to test the real checks.
- **Email.** Without `RESEND_API_KEY` every email stays in the `outbox` table. `HACKDAY_DEV_MAIL=1` prints each one in the dev server's log.
- **Pictures.** The local storage service may refuse uploads, so a picture upload can fail locally that works in the cloud.
- **Page captures** (the screenshot and clip of a submitted link) run in Vercel Sandbox. They need `CAPTURE_SNAPSHOT` and a Vercel token, so locally a submit skips them.
- **Crons** (the after-close entry check, `/api/checks`) run only on production. Locally, call the route yourself.

### Tests

The unit tests (pure code in `lib/event/`, such as which commits a coding agent made, `tools.test.ts`):

```bash
npm test
```

The database tests (pgTAP, in `supabase/tests/database/`):

```bash
npx supabase test db
```

The end-to-end scripts in `supabase/scripts/` drive a running dev server on the local stack. Each one's first lines say which variables the server needs (most want `HACKDAY_FAKE_SUPABASE=1`, some `HACKDAY_FAKE_GITHUB=1`) and how to point it at the server (`--site`, or `SITE` for a few). For example:

```bash
node supabase/scripts/checkin-test.mjs --site http://localhost:4320
```

They make their own people and entries and remove them after.

## Looking at the cloud project

You need to be a member of the `supabase` org with access to the project.

- **Read the data**: the dashboard's table editor, or the CLI once logged in and linked (below): `npx supabase db query --linked "select …"`. Prefer reads. A write there is a write to production.
- **Run the site against it**: keep a second env file (say `.env.cloud`) with the cloud URL, anon key and service role key from the dashboard (Project Settings → API), and copy it over `.env.local` only while you need it. Leave the stand-in sign-in off: on the cloud it would make real accounts for any email typed.
- **Never** load `supabase/seed.sql` into the cloud. It holds old sample cities and people.

## Changing the schema

1. Add a file to `supabase/migrations/`, named `<yyyymmddhhmmss>_<what>.sql`, later than every file already there.
2. Apply it locally, either everything from scratch (this empties the local database):

   ```bash
   npx supabase db reset
   ```

   or only what is new:

   ```bash
   npx supabase migration up
   ```

3. Change the code and run the database tests and the scripts that touch it.
4. Open the pull request with the migration and the code together.

### Pushing a migration to the cloud

Only after review, and in an order production survives. Production runs the code on `main` the whole time:

- **A migration that adds** (a column with a default, a table, a function) goes first. The old code ignores it.
- **A migration that removes or renames** something goes last, once no deployed code (production, `internal-run`, `test-run`) reads the old name.

To push:

1. Log in and link once. The database password belongs to the project's admins: ask, and keep it out of every file.

   ```bash
   npx supabase login
   ```

   ```bash
   npx supabase link --project-ref zwybzivdjwharcvdkzwk
   ```

2. See what would run, then run it:

   ```bash
   npx supabase db push --linked --dry-run
   ```

   ```bash
   npx supabase db push --linked
   ```

`db push` refuses migrations older than the cloud's newest one unless you pass `--include-all`. Some migrations were applied by hand with `npx supabase db query --linked -f <file>` and then marked done with `npx supabase migration repair --status applied <version>`. Check `npx supabase migration list --linked` before assuming what the cloud has.

### The editor server function

The `mcp` function (`supabase/functions/mcp/`) runs on the cloud project. It reads `HACKDAY_SITE_URL` (a function secret) to reach the site:

```bash
npx supabase functions deploy mcp --project-ref zwybzivdjwharcvdkzwk
```

## Settings on Vercel

The Vercel project `hackday` (Supabase team) carries the cloud's keys and the rest for Production and Preview. They are stored as sensitive values, so they cannot be read back from Vercel. Local values go in `.env.local`, and `env.example` lists every name with a line on what it does. The ones that exist only on Vercel:

| Name | For |
|---|---|
| `NEXT_PUBLIC_BASE_PATH`, `SITE_URL` | Production's address under `supabase.com/builderday` (the build stops without them) |
| `CRON_SECRET` | The after-close check's cron |
| `CAPTURE_SNAPSHOT`, `CAPTURE_WORKER_SECRET` | Page captures and the page readers |
| `GITHUB_TOKEN` to `GITHUB_TOKEN_6` | The repository checks, spread over several accounts |
| `LUMA_API_KEY`, `LUMA_WEBHOOK_SECRET` | Guests from Luma |
| `RESEND_API_KEY`, `MAIL_FROM` | Email |

The keys a page can see (`NEXT_PUBLIC_*`) are read when the site is built: after changing one, deploy again.
