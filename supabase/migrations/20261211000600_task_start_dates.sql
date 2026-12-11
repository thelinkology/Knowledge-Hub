-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Task start dates, for the task board's Gantt view: a task runs from starts_on to due_on. Either may be empty
-- (only a due date = a milestone on its day; neither = not scheduled), but a start never comes after the due
-- date. save_client_task takes `startsOn` like `dueOn` (left out = kept).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.client_tasks add column starts_on date;
alter table public.client_tasks add constraint client_tasks_dates_check
    check (starts_on is null or due_on is null or starts_on <= due_on);

create or replace function public.save_client_task(
    p_client_id uuid,
    p_task_id uuid,
    p_fields jsonb,
    p_assignee_ids uuid[],
    p_saved_by uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_old public.client_tasks;
    v_id uuid;
    v_status public.task_status;
begin
    -- One writer at a time per client, so numbers and positions never collide
    perform 1 from public.clients where id = p_client_id for update;
    if not found then raise exception 'CLIENT_NOT_FOUND'; end if;

    if p_task_id is null then
        v_status := coalesce((p_fields ->> 'status')::public.task_status, 'todo');
        insert into public.client_tasks (
            client_id, number, title, details, status, kind, priority, starts_on, due_on, build_id, position, created_by, updated_by
        ) values (
            p_client_id,
            coalesce((select max(number) from public.client_tasks where client_id = p_client_id), 0) + 1,
            p_fields ->> 'title', coalesce(p_fields ->> 'details', ''), v_status,
            coalesce((p_fields ->> 'kind')::public.task_kind, 'task'),
            coalesce((p_fields ->> 'priority')::public.task_priority, 'normal'),
            (p_fields ->> 'startsOn')::date, (p_fields ->> 'dueOn')::date, (p_fields ->> 'buildId')::uuid,
            coalesce((select max(position) + 1 from public.client_tasks where client_id = p_client_id and status = v_status), 0),
            p_saved_by, p_saved_by
        ) returning id into v_id;
    else
        select * into v_old from public.client_tasks where id = p_task_id and client_id = p_client_id;
        if not found then raise exception 'TASK_NOT_FOUND'; end if;
        v_status := coalesce((p_fields ->> 'status')::public.task_status, v_old.status);
        update public.client_tasks set
            title = coalesce(p_fields ->> 'title', title),
            details = coalesce(p_fields ->> 'details', details),
            status = v_status,
            kind = coalesce((p_fields ->> 'kind')::public.task_kind, kind),
            priority = coalesce((p_fields ->> 'priority')::public.task_priority, priority),
            starts_on = case when p_fields ? 'startsOn' then (p_fields ->> 'startsOn')::date else starts_on end,
            due_on = case when p_fields ? 'dueOn' then (p_fields ->> 'dueOn')::date else due_on end,
            build_id = case when p_fields ? 'buildId' then (p_fields ->> 'buildId')::uuid else build_id end,
            position = case
                when v_status = v_old.status then position
                else coalesce(
                    (select max(t.position) + 1 from public.client_tasks t
                     where t.client_id = p_client_id and t.status = v_status),
                    0)
            end,
            updated_by = p_saved_by
        where id = p_task_id;
        v_id := p_task_id;
    end if;

    delete from public.client_task_assignees
    where task_id = v_id and user_id <> all (coalesce(p_assignee_ids, '{}'));
    insert into public.client_task_assignees (task_id, user_id)
    select v_id, unnest(coalesce(p_assignee_ids, '{}'))
    on conflict do nothing;

    return v_id;
end $$;

revoke execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) to service_role;
