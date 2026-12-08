-- BASELINE — applied to every Demo Instance. Edit here, then
-- `npm run baseline:sync`. Do not edit a copy.
--
-- Supabase's default privileges grant ALL on new `public` tables to `anon`
-- and `authenticated`, and ALL includes TRUNCATE. TRUNCATE ignores RLS. The
-- Data API has no way to issue it, so this was never reachable, but nothing
-- in a demo needs it either. Anonymous /join guests hold `authenticated`, so
-- the grant should not be there.

revoke truncate on all tables in schema public from anon, authenticated;

-- Tables created later in `public` start without it too.
alter default privileges in schema public
  revoke truncate on tables from anon, authenticated;
