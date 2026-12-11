-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- One save, one write to the activity log. A save that changes several things (the status, the labels and
-- who works on an issue) records one row per change; record_client_activity writes them in one call. One
-- multi-row insert would give every row the same now(), and the log (newest first) would then show them in no
-- particular order, so each row is a microsecond after the one before it, in the order given.
--
-- p_entries: a JSON array of { client_id, area, action, subject_id?, subject_label, details?, mentions?,
-- shared_with_client? } (server/actions/activity: recordActivity). The table's checks apply as usual.
-- Called by the server only (service role).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create function public.record_client_activity(p_actor_id uuid, p_entries jsonb) returns void
language sql security definer set search_path = '' as $$
    insert into public.client_activity (
        client_id, actor_id, area, action, subject_id, subject_label, details, mentions, shared_with_client, created_at
    )
    select
        (e ->> 'client_id')::uuid,
        p_actor_id,
        (e ->> 'area')::public.activity_area,
        e ->> 'action',
        (e ->> 'subject_id')::uuid,
        coalesce(e ->> 'subject_label', ''),
        coalesce(e -> 'details', '{}'::jsonb),
        array(select jsonb_array_elements_text(coalesce(e -> 'mentions', '[]'::jsonb)))::uuid[],
        coalesce((e ->> 'shared_with_client')::boolean, false),
        now() + (n - 1) * interval '1 microsecond'
    from jsonb_array_elements(p_entries) with ordinality as entries (e, n)
    order by n;
$$;

revoke execute on function public.record_client_activity(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_client_activity(uuid, jsonb) to service_role;
