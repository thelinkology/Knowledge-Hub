-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- session_profile(): everything the server needs to know about the signed-in person on every request, in one
-- round trip — their profile, their clients (client accounts read only those), whether they have a verified
-- authenticator app (TOTP) and whether an administrator requires one. Replaces a profile query plus a
-- has_two_factor call (and a third call for accounts that are required to use two-factor sign-in).
--
-- Only ever the caller's own row (auth.uid(), from the JWT PostgREST has verified); nothing for anyone else.
-- Granted to authenticated because the server calls it with the person's own session.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create function public.session_profile() returns table (
    id uuid,
    email text,
    display_name text,
    role public.app_role,
    client_ids uuid[],
    two_factor_enabled boolean,
    two_factor_required boolean
)
language sql stable security definer set search_path = '' as $$
    select p.id, p.email, p.display_name, p.role,
           coalesce(
               (select array_agg(m.client_id order by m.client_id) from public.client_members m where m.user_id = p.id),
               '{}'
           ) as client_ids,
           exists (
               select 1 from auth.mfa_factors f
               where f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
           ) as two_factor_enabled,
           p.two_factor_required
    from public.profiles p
    where p.id = auth.uid()
$$;

revoke execute on function public.session_profile() from public, anon;
grant execute on function public.session_profile() to authenticated, service_role;
