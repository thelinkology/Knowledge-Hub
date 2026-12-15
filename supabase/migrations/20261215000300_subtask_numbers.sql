-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Subtasks are numbered under their main task: T-002.1, T-002.2 … instead of taking the client's next task number.
-- `number` counts main tasks per client, and subtasks per main task; `parent_number` is the main task's (neither ever
-- changes), so a subtask's code needs no second look-up. Existing subtasks are renumbered in the order they were
-- added, in the activity log too: their old numbers go to the next main tasks. Main tasks keep theirs.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.client_tasks drop constraint client_tasks_client_id_number_key;
alter table public.client_tasks add column parent_number integer;

-- Renumbering isn't an edit: updated_at stays
alter table public.client_tasks disable trigger client_tasks_updated_at;

with renumbered as (
    select s.id, m.number as parent_number, row_number() over (partition by s.parent_id order by s.number) as number
    from public.client_tasks s join public.client_tasks m on m.id = s.parent_id
)
update public.client_tasks t set number = r.number, parent_number = r.parent_number
from renumbered r where t.id = r.id;

alter table public.client_tasks enable trigger client_tasks_updated_at;

update public.client_activity a
set subject_label = 'T-' || lpad(t.parent_number::text, greatest(3, length(t.parent_number::text)), '0') || '.' || t.number
from public.client_tasks t
where a.area = 'task' and a.subject_id = t.id and t.parent_id is not null;

alter table public.client_tasks add constraint client_tasks_parent_number_check
    check ((parent_id is null) = (parent_number is null));
create unique index client_tasks_main_number_key on public.client_tasks (client_id, number) where parent_id is null;
create unique index client_tasks_subtask_number_key on public.client_tasks (parent_id, number)
    where parent_id is not null;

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
            client_id, parent_id, parent_number, number, title, details, status, kind, priority, starts_on, due_on,
            build_id, position, created_by, updated_by
        ) values (
            p_client_id, v_parent.id, v_parent.number,
            case
                when v_parent.id is null then coalesce(
                    (select max(t.number) from public.client_tasks t
                     where t.client_id = p_client_id and t.parent_id is null), 0)
                else coalesce(
                    (select max(t.number) from public.client_tasks t where t.parent_id = v_parent.id), 0)
            end + 1,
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
