-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Users & roles page: accounts with when they last signed in, and whether they have yet (status 'active')
-- or not ('invited': the account exists but its owner has never signed in). Sign-in times live in Supabase's
-- auth.users, which only this function (service role) reads.
--
-- p_q matches name or email (a plain substring, no pattern characters); p_role and p_status filter
-- (null = all). Ordered by name; p_offset / p_limit page it; `total` is the number of matches.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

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
    select m.id, m.email, m.display_name, m.role, m.created_at, m.last_sign_in_at, count(*) over () as total
    from matches m
    order by lower(m.display_name), m.id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 25), 1), 200)
$$;

revoke execute on function public.list_user_accounts(text, public.app_role, text, integer, integer)
    from public, anon, authenticated;
grant execute on function public.list_user_accounts(text, public.app_role, text, integer, integer) to service_role;
