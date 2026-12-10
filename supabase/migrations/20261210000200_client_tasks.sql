-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Client task board: the delivery team's tasks per client (T-001, T-002 …) in four columns (to do, in
-- progress, in review, done), ordered by position and moved by dragging, each with a comment thread. Editors
-- read (like the rest of the client workspace); nobody in the browser writes: the server calls
-- save_client_task / move_client_task, and adds or removes comments after checking the person may.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create type public.task_status as enum ('todo', 'in_progress', 'in_review', 'done');
create type public.task_kind as enum ('task', 'bug', 'change', 'question');
create type public.task_priority as enum ('low', 'normal', 'high');

create table public.client_tasks (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    -- T-001, T-002 … per client, assigned by save_client_task
    number integer not null check (number > 0),
    title text not null check (char_length(title) between 2 and 200),
    details text not null default '' check (char_length(details) <= 20000),
    status public.task_status not null default 'todo',
    kind public.task_kind not null default 'task',
    priority public.task_priority not null default 'normal',
    due_on date,
    build_id uuid references public.client_builds (id) on delete set null,
    -- Order within its column (0 = top)
    position integer not null default 0 check (position >= 0),
    created_by uuid references public.profiles (id) on delete set null,
    updated_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, number)
);

create index client_tasks_board_idx on public.client_tasks (client_id, status, position);

create trigger client_tasks_updated_at before update on public.client_tasks
    for each row execute function public.set_updated_at();

create table public.client_task_assignees (
    task_id uuid not null references public.client_tasks (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    primary key (task_id, user_id)
);

create index client_task_assignees_user_idx on public.client_task_assignees (user_id);

-- The conversation on a task, oldest first. A comment is removed by its author; it is never edited.
create table public.client_task_comments (
    id uuid primary key default gen_random_uuid(),
    task_id uuid not null references public.client_tasks (id) on delete cascade,
    author_id uuid references public.profiles (id) on delete set null,
    body text not null check (char_length(btrim(body)) between 1 and 5000),
    created_at timestamptz not null default now()
);

create index client_task_comments_task_idx on public.client_task_comments (task_id, created_at);

-- Adds a task (p_task_id null: the client's next number, at the bottom of its column) or changes one (a new
-- status puts it at the bottom of that column), and sets its assignees to exactly p_assignee_ids.
-- p_fields: title, details, status, kind, priority, dueOn, buildId. Returns the task's id.
create function public.save_client_task(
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
            client_id, number, title, details, status, kind, priority, due_on, build_id, position, created_by, updated_by
        ) values (
            p_client_id,
            coalesce((select max(number) from public.client_tasks where client_id = p_client_id), 0) + 1,
            p_fields ->> 'title', coalesce(p_fields ->> 'details', ''), v_status,
            coalesce((p_fields ->> 'kind')::public.task_kind, 'task'),
            coalesce((p_fields ->> 'priority')::public.task_priority, 'normal'),
            (p_fields ->> 'dueOn')::date, (p_fields ->> 'buildId')::uuid,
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

-- Moves a task to p_status at p_index (0 = top; past the end = bottom). The column it lands in and the one it
-- left are renumbered 0, 1, 2 … in one transaction; only rows whose place changes are written.
create function public.move_client_task(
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
    select * into v_old from public.client_tasks where id = p_task_id and client_id = p_client_id;
    if not found then raise exception 'TASK_NOT_FOUND'; end if;

    select least(greatest(coalesce(p_index, 0), 0), count(*)) into v_index
    from public.client_tasks
    where client_id = p_client_id and status = p_status and id <> p_task_id;

    -- The landing column without the task, leaving a gap at v_index
    with others as (
        select id, (row_number() over (order by position, number) - 1)::integer as idx
        from public.client_tasks
        where client_id = p_client_id and status = p_status and id <> p_task_id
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
            where client_id = p_client_id and status = v_old.status
        )
        update public.client_tasks t set position = r.idx
        from rest r
        where t.id = r.id and t.position <> r.idx;
    end if;
end $$;

alter table public.client_tasks enable row level security;
alter table public.client_task_assignees enable row level security;
alter table public.client_task_comments enable row level security;

create policy "editors read tasks" on public.client_tasks for select to authenticated
    using (public.is_editor());
create policy "editors read task assignees" on public.client_task_assignees for select to authenticated
    using (public.is_editor());
create policy "editors read task comments" on public.client_task_comments for select to authenticated
    using (public.is_editor());

revoke insert, update, delete, truncate on
    public.client_tasks, public.client_task_assignees, public.client_task_comments
from anon, authenticated;
revoke all on public.client_tasks, public.client_task_assignees, public.client_task_comments from anon;

revoke execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) from public, anon, authenticated;
revoke execute on function public.move_client_task(uuid, uuid, public.task_status, integer, uuid)
    from public, anon, authenticated;
grant execute on function public.save_client_task(uuid, uuid, jsonb, uuid[], uuid) to service_role;
grant execute on function public.move_client_task(uuid, uuid, public.task_status, integer, uuid) to service_role;
