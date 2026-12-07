-- OPTIONAL hardening. Required only if you SELF-HOST Supabase.
-- On hosted Supabase, tokens from Firebase projects you have not registered in
-- Authentication > Third-Party Auth are rejected before they reach Postgres.
-- Running this on hosted Supabase is still safe and gives defence in depth.
--
-- Firebase signs every project's tokens with the same keys, so without this a
-- token from an unrelated Firebase project could reach your database.
--
-- Replace <firebase-project-id> before running. Keep `as restrictive`.

create or replace function public.is_trusted_jwt()
returns boolean
language sql
stable
as $$
  select auth.jwt() ->> 'iss' = 'https://securetoken.google.com/<firebase-project-id>'
     and auth.jwt() ->> 'aud' = '<firebase-project-id>'
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'users', 'user_preferences', 'folders', 'notes', 'tags', 'note_tags',
    'journal_entries', 'tasks', 'subtasks', 'vault_metadata', 'vault_items',
    'files', 'sync_metadata'
  ] loop
    execute format($p$create policy %I on public.%I as restrictive to authenticated
                      using ((select public.is_trusted_jwt()))$p$, t || '_trusted_issuer', t);
  end loop;
end
$$;
