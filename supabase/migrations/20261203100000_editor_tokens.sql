-- An editor signed in through the browser holds a token for the account, not for a place on a list
-- (lib/server/keys.ts makeEditorToken). Its signature covers editor_version: bumping it (the editor's sign_out, or
-- Sign out on the site) ends every editor token the account had. A place's own key keeps passes.editor_version.
alter table public.people add column if not exists editor_version integer not null default 0;
