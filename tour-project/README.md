# The platform tour's Supabase project

The tour slides on the wall (scene kind `chapter`, between "Platform tour" and "Say what you want") are the console's
platform tour (`supabase/explain-demo-console`, `demos/platform-tour`). Their live chapters read and write a Supabase
project of their own. That project is never Builder Day's: it holds retail customers, orders and a product corpus.

## Where things are

| | |
|---|---|
| `tour-project/supabase/` | the project: migrations, the `enrich-note` function, `config.toml` |
| `tour-project/seed/` | the facts row, the vector corpus, customer logos |
| `tour-project/scripts/seed.ts` | `npm run tour:seed` |
| `components/tour/` | the slides: `scene.tsx` (the frame), `proofs.tsx` (the live chapters), `tour.css` (styles) |
| `lib/tour/` | the chapters (`content.ts`), their data, `slides.ts` (what the deck asks), `server/` |
| `app/api/tour/` | the routes the live chapters call; a host of the wall's city only |
| `public/tour-catalog/`, `public/tour-logos/` | pictures |

The tour's styles are a separate Tailwind build with the console's theme. `components/tour/postcss-scope.cjs` puts
every rule of `tour.css` under `.tour-root`, so nothing reaches the rest of the site.

## Setting it up

1. Create a Supabase project (Postgres 17).
2. From `tour-project/`: `supabase link --project-ref <ref>`, then `supabase db push`, then
   `supabase functions deploy enrich-note`.
3. On the project, set the function's secrets: `AI_GATEWAY_API_KEY` and `ENRICH_MODEL` (`openai/gpt-4o-mini`).
4. Expose the `tour` schema to the Data API (Settings, API), as `config.toml` does locally.
5. In `.env.local` (and on the host): `TOUR_SUPABASE_URL`, `TOUR_SUPABASE_PUBLISHABLE_KEY`,
   `TOUR_SUPABASE_SECRET_KEY`, `TOUR_PERSONA_PASSWORD`, `AI_GATEWAY_API_KEY` (see `env.example`).
6. `npm run tour:seed`.

Decks made before the tour slides need `supabase/migrations/20261207120000_tour_chapters.sql` on Builder Day's
project; new decks get them from `lib/stage/deck.ts`.
