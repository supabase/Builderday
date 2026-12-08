-- The fair-play checks ask GitHub's push log again with the ETag of their last full read: GitHub answers "not changed"
-- without counting it against the hourly allowance. Kept as '<token>:<etag>' (an ETag is only honoured for the token
-- that got it).
alter table public.entry_checks add column if not exists gh_etag text;
