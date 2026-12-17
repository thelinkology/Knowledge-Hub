-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Two-factor sign-in, enforced by the database too (defense in depth). The app already refuses a session that
-- owes its code (getAuthState); this makes Postgres refuse it as well, so a password-only session token can't
-- read anything through the Data API even by someone holding the project's publishable key.
--
-- session_meets_two_factor(): true when the session's JWT says aal2, or the person has no verified
-- authenticator app (TOTP). Every table in public with row level security gets a RESTRICTIVE select policy
-- calling it: it's ANDed with the existing read policies, so it only ever takes access away. Written as
-- `(select …)` so Postgres runs it once per query, not once per row.
--
-- "Required but not set up yet" (TWO_FACTOR_ENABLED / profiles.two_factor_required) stays the server's to enforce:
-- the database can't see the environment variable, and such a person has no factor to pass.
--
-- New tables: add the same policy (tests/db/twoFactor.test.ts fails for a table without it).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create function public.session_meets_two_factor() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
        or not exists (
            select 1 from auth.mfa_factors f
            where f.user_id = auth.uid() and f.factor_type = 'totp' and f.status = 'verified'
        )
$$;

revoke execute on function public.session_meets_two_factor() from public, anon;
grant execute on function public.session_meets_two_factor() to authenticated, service_role;

do $$
declare
    t record;
begin
    for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
        execute format(
            'create policy "two-factor sign-in passed" on public.%I as restrictive for select to authenticated using ((select public.session_meets_two_factor()))',
            t.tablename
        );
    end loop;
end $$;
