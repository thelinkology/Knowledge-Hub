-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- "Updates for you" on Home: the latest activity that concerns one person, across their clients. An entry
-- concerns them when it @mentions them (a comment, an assignment), or when it is about an issue they reported
-- or are assigned to. Their own actions are left out (they know what they did).
--
-- p_client_ids is the person's client scope, decided by the server (SessionUser.clientIds): null = every
-- client (the team), which reads every entry. A list (a client's viewer) reads only the entries shared with
-- the client, of those clients: the same rule as the activity read policy, so a viewer never sees internal
-- activity. Newest first; p_limit is kept between 1 and 50. Called by the server only (service role).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create function public.activity_for_person(p_user_id uuid, p_client_ids uuid[], p_limit integer)
returns table (
    id uuid,
    client_id uuid,
    client_name text,
    area public.activity_area,
    action text,
    subject_id uuid,
    subject_label text,
    details jsonb,
    mentions uuid[],
    actor_id uuid,
    actor_name text,
    created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
    with my_issues as (
        select i.id from public.client_issues i where i.reported_by = p_user_id
        union
        select a.issue_id from public.client_issue_assignees a where a.user_id = p_user_id
    )
    select a.id, a.client_id, c.name, a.area, a.action, a.subject_id, a.subject_label, a.details, a.mentions,
           a.actor_id, p.display_name, a.created_at
    from public.client_activity a
    join public.clients c on c.id = a.client_id
    left join public.profiles p on p.id = a.actor_id
    where a.actor_id is distinct from p_user_id
      and (p_client_ids is null or (a.shared_with_client and a.client_id = any (p_client_ids)))
      and (
          a.mentions @> array[p_user_id]
          or (a.area = 'issue' and a.subject_id in (select m.id from my_issues m))
      )
    order by a.created_at desc, a.id desc
    limit least(greatest(coalesce(p_limit, 8), 1), 50)
$$;

revoke execute on function public.activity_for_person(uuid, uuid[], integer) from public, anon, authenticated;
grant execute on function public.activity_for_person(uuid, uuid[], integer) to service_role;

-- "Mentions me" (Home, and the Activity tab's "Mentioned only") and "issues I reported" without a full scan
create index client_activity_mentions_idx on public.client_activity using gin (mentions);
create index client_issues_reported_by_idx on public.client_issues (reported_by) where reported_by is not null;
