-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Two-factor sign-in (every role). The factors themselves are Supabase Auth's TOTP factors in
-- auth.mfa_factors: people add one on My profile (an authenticator app), and administrators can remove them
-- ("reset", for a lost phone). A session that has passed the code carries aal = 'aal2' in its JWT.
--
-- has_two_factor(user): whether someone has a verified authenticator app, so the server knows a password-only
-- (aal1) session isn't enough. Read from the database, never from the session cookie (whose user object the
-- browser could edit). Only TOTP counts: it is the only factor the app can check.
--
-- list_user_accounts gains `two_factor_enabled` for the Users & roles page.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create function public.has_two_factor(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from auth.mfa_factors f
        where f.user_id = p_user and f.factor_type = 'totp' and f.status = 'verified'
    )
$$;

revoke execute on function public.has_two_factor(uuid) from public, anon, authenticated;
grant execute on function public.has_two_factor(uuid) to service_role;

-- A new column changes the return type, so the function is replaced rather than altered
drop function public.list_user_accounts(text, public.app_role, text, integer, integer);

create function public.list_user_accounts(
    p_q text,
    p_role public.app_role,
    p_status text,
    p_offset integer,
    p_limit integer
) returns table (
    id uuid,
    email text,
    display_name text,
    role public.app_role,
    created_at timestamptz,
    last_sign_in_at timestamptz,
    two_factor_enabled boolean,
    total bigint
)
language sql stable security definer set search_path = '' as $$
    with matches as (
        select p.id, p.email, p.display_name, p.role, p.created_at, u.last_sign_in_at
        from public.profiles p
        left join auth.users u on u.id = p.id
        where (p_role is null or p.role = p_role)
          and (
              coalesce(p_q, '') = ''
              or strpos(lower(p.display_name), lower(p_q)) > 0
              or strpos(lower(p.email), lower(p_q)) > 0
          )
          and (
              p_status is null
              or (p_status = 'active' and u.last_sign_in_at is not null)
              or (p_status = 'invited' and u.last_sign_in_at is null)
          )
    )
    select m.id, m.email, m.display_name, m.role, m.created_at, m.last_sign_in_at,
           exists (
               select 1 from auth.mfa_factors f
               where f.user_id = m.id and f.factor_type = 'totp' and f.status = 'verified'
           ) as two_factor_enabled,
           count(*) over () as total
    from matches m
    order by lower(m.display_name), m.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 25), 1), 200)
$$;

revoke execute on function public.list_user_accounts(text, public.app_role, text, integer, integer)
    from public, anon, authenticated;
grant execute on function public.list_user_accounts(text, public.app_role, text, integer, integer) to service_role;
