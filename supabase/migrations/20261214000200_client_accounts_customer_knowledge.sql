-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Client accounts (role 'viewer', shown as "Client") read only customer-facing knowledge: published articles
-- whose audience is 'customer', shared or for their own clients. Internal articles (the default audience)
-- stay with the team. The server applies the same rule in every read; this keeps the database in step.
--
--   • RLS "read articles": the non-editor branch also needs audience = 'customer'.
--   • search_knowledge gains p_customer_only (default false): when set, internal articles are left out.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

drop policy "read articles" on public.articles;
create policy "read articles" on public.articles for select to authenticated
    using (
        public.is_editor()
        or (status = 'published' and audience = 'customer' and public.can_read_client(client_id))
    );

drop function public.search_knowledge(text, uuid[], uuid, text[], boolean, integer);

create function public.search_knowledge(
    p_query text,
    p_client_ids uuid[] default null,
    p_product_id uuid default null,
    p_types text[] default array['article', 'asset'],
    p_include_drafts boolean default false,
    p_limit integer default 20,
    p_customer_only boolean default false
) returns table (
    item_type text,
    id uuid,
    title text,
    summary text,
    kind text,
    client_id uuid,
    product_id uuid,
    status public.publish_status,
    updated_at timestamptz,
    rank real,
    snippet text
)
language sql stable security definer set search_path = '' as $$
    with q as (select websearch_to_tsquery('english'::regconfig, coalesce(p_query, '')) as query)
    select * from (
        select 'article'::text, a.id, a.title, a.summary, a.kind::text, a.client_id, a.product_id, a.status,
               a.updated_at, ts_rank(a.search, q.query) as rank,
               ts_headline('english'::regconfig, a.body, q.query,
                   'MaxWords=35, MinWords=15, MaxFragments=2, StartSel=**, StopSel=**') as snippet
        from public.articles a, q
        where 'article' = any (p_types)
          and a.search @@ q.query
          and (a.status = 'published' or (p_include_drafts and a.status = 'draft'))
          and (not p_customer_only or a.audience = 'customer')
          and (p_client_ids is null or a.client_id is null or a.client_id = any (p_client_ids))
          and (p_product_id is null or a.product_id = p_product_id)
        union all
        select 'asset'::text, l.id, l.title, l.summary, l.kind::text, l.client_id, l.product_id, l.status,
               l.updated_at, ts_rank(l.search, q.query),
               ts_headline('english'::regconfig, l.body, q.query,
                   'MaxWords=35, MinWords=15, MaxFragments=2, StartSel=**, StopSel=**')
        from public.library_assets l, q
        where 'asset' = any (p_types)
          and l.search @@ q.query
          and (l.status = 'published' or (p_include_drafts and l.status = 'draft'))
          and (p_client_ids is null or l.client_id is null or l.client_id = any (p_client_ids))
          and (p_product_id is null or l.product_id = p_product_id)
    ) results
    order by rank desc, updated_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

revoke execute on function public.search_knowledge(text, uuid[], uuid, text[], boolean, integer, boolean)
    from public, anon, authenticated;
grant execute on function public.search_knowledge(text, uuid[], uuid, text[], boolean, integer, boolean)
    to service_role;
