-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Subtasks: a task may sit under a main task of the same client (one level: a subtask has no subtasks). A subtask
-- is a task like any other (number, dates, assignees, comments, status), shown under its main task in the task
-- dialog and the Gantt chart. The board's columns hold main tasks only, so positions are counted among main tasks
-- per column, and among a main task's subtasks for those.
--
-- save_client_task takes `parentId` for a new task only: a saved task never changes parent (time is logged on main
-- tasks, so a task with hours can't quietly become a subtask). move_client_task moves main tasks only.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.client_tasks add column parent_id uuid references public.client_tasks (id) on delete cascade;
alter table public.client_tasks add constraint client_tasks_not_own_parent check (parent_id <> id);

create index client_tasks_parent_idx on public.client_tasks (parent_id, position) where parent_id is not null;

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
    v_parent public.client_tasks;
    v_id uuid;
    v_status public.task_status;
begin
    -- One writer at a time per client, so numbers and positions never collide
    perform 1 from public.clients where id = p_client_id for update;
    if not found then raise exception 'CLIENT_NOT_FOUND'; end if;

    if p_task_id is null then
        if (p_fields ->> 'parentId') is not null then
            select * into v_parent from public.client_tasks
            where id = (p_fields ->> 'parentId')::uuid and client_id = p_client_id;
            if not found then raise exception 'SUBTASK_PARENT_MISSING'; end if;
            if v_parent.parent_id is not null then raise exception 'SUBTASK_TOO_DEEP'; end if;
        end if;
        v_status := coalesce((p_fields ->> 'status')::public.task_status, 'todo');
        insert into public.client_tasks (
            client_id, parent_id, number, title, details, status, kind, priority, starts_on, due_on, build_id, position,
            created_by, updated_by
        ) values (
            p_client_id, v_parent.id,
            coalesce((select max(number) from public.client_tasks where client_id = p_client_id), 0) + 1,
            p_fields ->> 'title', coalesce(p_fields ->> 'details', ''), v_status,
            coalesce((p_fields ->> 'kind')::public.task_kind, 'task'),
            coalesce((p_fields ->> 'priority')::public.task_priority, 'normal'),
            (p_fields ->> 'startsOn')::date, (p_fields ->> 'dueOn')::date, (p_fields ->> 'buildId')::uuid,
            case
                when v_parent.id is null then coalesce(
                    (select max(t.position) + 1 from public.client_tasks t
                     where t.client_id = p_client_id and t.status = v_status and t.parent_id is null), 0)
                else coalesce(
                    (select max(t.position) + 1 from public.client_tasks t where t.parent_id = v_parent.id), 0)
            end,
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
                -- A subtask keeps its place under its main task whatever its status
                when v_status = v_old.status or v_old.parent_id is not null then position
                else coalesce(
                    (select max(t.position) + 1 from public.client_tasks t
                     where t.client_id = p_client_id and t.status = v_status and t.parent_id is null),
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

-- As before, among main tasks only (a subtask isn't on the board: TASK_NOT_FOUND)
create or replace function public.move_client_task(
    p_client_id uuid,
    p_task_id uuid,
    p_status public.task_status,
    p_index integer,
    p_moved_by uuid
) returns void
language plpgsql security definer set search_path = '' as $$
declare
    v_old public.client_tasks;
    v_index integer;
begin
    perform 1 from public.clients where id = p_client_id for update;
    if not found then raise exception 'CLIENT_NOT_FOUND'; end if;
    select * into v_old from public.client_tasks
    where id = p_task_id and client_id = p_client_id and parent_id is null;
    if not found then raise exception 'TASK_NOT_FOUND'; end if;

    select least(greatest(coalesce(p_index, 0), 0), count(*)) into v_index
    from public.client_tasks
    where client_id = p_client_id and status = p_status and parent_id is null and id <> p_task_id;

    -- The landing column without the task, leaving a gap at v_index
    with others as (
        select id, (row_number() over (order by position, number) - 1)::integer as idx
        from public.client_tasks
        where client_id = p_client_id and status = p_status and parent_id is null and id <> p_task_id
    ), placed as (
        select id, case when idx < v_index then idx else idx + 1 end as new_position from others
    )
    update public.client_tasks t set position = p.new_position
    from placed p
    where t.id = p.id and t.position <> p.new_position;

    update public.client_tasks set status = p_status, position = v_index, updated_by = p_moved_by
    where id = p_task_id and (status <> p_status or position <> v_index);

    -- The column it left closes the gap
    if v_old.status <> p_status then
        with rest as (
            select id, (row_number() over (order by position, number) - 1)::integer as idx
            from public.client_tasks
            where client_id = p_client_id and status = v_old.status and parent_id is null
        )
        update public.client_tasks t set position = r.idx
        from rest r
        where t.id = r.id and t.position <> r.idx;
    end if;
end $$;

revoke execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) from public, anon, authenticated;
revoke execute on function public.move_client_task(uuid, uuid, public.task_status, integer, uuid)
    from public, anon, authenticated;
grant execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) to service_role;
grant execute on function public.move_client_task(uuid, uuid, public.task_status, integer, uuid) to service_role;
