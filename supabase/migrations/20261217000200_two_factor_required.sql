-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Two-factor sign-in required per account. An administrator switches `profiles.two_factor_required` on for
-- someone (Users & roles); from then on that person can't reach the app without an authenticator app: they set
-- one up right after their password, and can't turn theirs off. TWO_FACTOR_ENABLED=true still requires it for
-- everyone, whatever this says. Set only by the server (no browser writes, as everywhere).
--
-- list_user_accounts gains `two_factor_required` for the toggle.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.profiles add column two_factor_required boolean not null default false;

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
    two_factor_required boolean,
    total bigint
)
language sql stable security definer set search_path = '' as $$
    with matches as (
        select p.id, p.email, p.display_name, p.role, p.created_at, p.two_factor_required, u.last_sign_in_at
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
           m.two_factor_required,
           count(*) over () as total
    from matches m
    order by lower(m.display_name), m.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 25), 1), 200)
$$;

revoke execute on function public.list_user_accounts(text, public.app_role, text, integer, integer)
    from public, anon, authenticated;
grant execute on function public.list_user_accounts(text, public.app_role, text, integer, integer) to service_role;
