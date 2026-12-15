-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Time tracking: the hours the team spends per client, logged on the client's main tasks (never on a subtask), and
-- the hours each client has bought.
--
--   time_entries         one person's minutes on one main task on one day. `scoped` hours draw from the client's
--                        bucket; the others are tracked but don't. Entries outlive the person (person_name) and
--                        keep their task: a task with hours can't be deleted, only the whole client can.
--   time_timers          the timer a person has running (one each); stop_time_timer turns it into an entry.
--   client_hour_buckets  the hours bought: a client's bucket is the sum of its lines (the first purchase, top-ups).
--
-- Totals are summed in SQL (client_hours, time_report), so they never depend on how many rows an API call returns.
-- Editors read entries and buckets, a person their own timer; nobody in the browser writes.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

-- Lets an entry's (client, task) pair be checked as one foreign key
alter table public.client_tasks add constraint client_tasks_client_id_id_key unique (client_id, id);

create table public.time_entries (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    task_id uuid not null,
    user_id uuid references public.profiles (id) on delete set null,
    -- Who it was when logged: shown once their account is gone
    person_name text not null check (char_length(btrim(person_name)) between 1 and 200),
    spent_on date not null,
    minutes integer not null check (minutes between 1 and 1440),
    note text not null default '' check (char_length(note) <= 500),
    scoped boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    -- No action (not cascade): deleting a task with hours is refused; deleting the client removes both
    constraint time_entries_task_fkey foreign key (client_id, task_id) references public.client_tasks (client_id, id)
);

create index time_entries_person_idx on public.time_entries (user_id, spent_on);
create index time_entries_client_idx on public.time_entries (client_id, spent_on);
create index time_entries_task_idx on public.time_entries (task_id);
create index time_entries_day_idx on public.time_entries (spent_on);

create trigger time_entries_updated_at before update on public.time_entries
    for each row execute function public.set_updated_at();

create table public.time_timers (
    user_id uuid primary key references public.profiles (id) on delete cascade,
    task_id uuid not null references public.client_tasks (id) on delete cascade,
    note text not null default '' check (char_length(note) <= 500),
    scoped boolean not null default true,
    started_at timestamptz not null default now()
);

create index time_timers_task_idx on public.time_timers (task_id);

create table public.client_hour_buckets (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    name text not null check (char_length(btrim(name)) between 1 and 120),
    minutes integer not null check (minutes between 1 and 6000000),
    starts_on date not null default current_date,
    note text not null default '' check (char_length(note) <= 500),
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index client_hour_buckets_client_idx on public.client_hour_buckets (client_id, starts_on);

create trigger client_hour_buckets_updated_at before update on public.client_hour_buckets
    for each row execute function public.set_updated_at();

-- Hours go on main tasks only (a task never becomes a subtask later: save_client_task)
create function public.check_time_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if exists (select 1 from public.client_tasks where id = new.task_id and parent_id is not null) then
        raise exception 'TIME_ON_SUBTASK';
    end if;
    return new;
end $$;

-- A person's day holds 24 hours at most: catches 80 typed for 8.0
create function public.check_time_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.user_id is not null and new.minutes + coalesce((
        select sum(minutes) from public.time_entries
        where user_id = new.user_id and spent_on = new.spent_on and id <> new.id
    ), 0) > 1440 then
        raise exception 'TIME_DAY_FULL';
    end if;
    return new;
end $$;

create trigger time_entries_main_task before insert or update of task_id on public.time_entries
    for each row execute function public.check_time_task();
create trigger time_entries_day before insert or update of minutes, spent_on on public.time_entries
    for each row execute function public.check_time_day();
create trigger time_timers_main_task before insert or update of task_id on public.time_timers
    for each row execute function public.check_time_task();

-- Stops the person's timer and logs its time on p_spent_on (their own date), in one transaction: if the entry is
-- refused, the timer keeps running. Returns the entry's id.
create function public.stop_time_timer(p_user_id uuid, p_person_name text, p_spent_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_timer public.time_timers;
    v_minutes integer;
    v_id uuid;
begin
    delete from public.time_timers where user_id = p_user_id returning * into v_timer;
    if not found then raise exception 'TIMER_NOT_RUNNING'; end if;
    v_minutes := greatest(round(extract(epoch from (now() - v_timer.started_at)) / 60)::integer, 1);
    if v_minutes > 1440 then raise exception 'TIMER_TOO_LONG'; end if;
    insert into public.time_entries (client_id, task_id, user_id, person_name, spent_on, minutes, note, scoped)
    select t.client_id, t.id, p_user_id, p_person_name, p_spent_on, v_minutes, v_timer.note, v_timer.scoped
    from public.client_tasks t where t.id = v_timer.task_id
    returning id into v_id;
    return v_id;
end $$;

-- Each client's bucket and what has been used of it, all time: one client, or (null) every client with a bucket or
-- any hours
create function public.client_hours(p_client_id uuid default null)
returns table (client_id uuid, client_name text, bucket_minutes bigint, scoped_minutes bigint, other_minutes bigint)
language sql stable security definer set search_path = '' as $$
    select c.id, c.name, coalesce(b.minutes, 0)::bigint, coalesce(e.scoped, 0)::bigint, coalesce(e.other, 0)::bigint
    from public.clients c
    left join (
        select h.client_id, sum(h.minutes) as minutes from public.client_hour_buckets h group by h.client_id
    ) b on b.client_id = c.id
    left join (
        select t.client_id,
               sum(t.minutes) filter (where t.scoped) as scoped,
               sum(t.minutes) filter (where not t.scoped) as other
        from public.time_entries t group by t.client_id
    ) e on e.client_id = c.id
    where case
        when p_client_id is null then b.client_id is not null or e.client_id is not null
        else c.id = p_client_id
    end
    order by c.name
$$;

-- The dashboard's figures for a period (either end may be open), a client and a person (null = all), as one object:
-- totals, then by day, client, main task and person (most hours first)
create function public.time_report(p_from date, p_to date, p_client_id uuid, p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
    with e as (
        select t.client_id, t.task_id, t.user_id, t.spent_on, t.minutes, t.scoped,
               coalesce(p.display_name, t.person_name) as person
        from public.time_entries t
        left join public.profiles p on p.id = t.user_id
        where (p_from is null or t.spent_on >= p_from)
          and (p_to is null or t.spent_on <= p_to)
          and (p_client_id is null or t.client_id = p_client_id)
          and (p_user_id is null or t.user_id = p_user_id)
    ), by_day as (
        select spent_on, coalesce(sum(minutes) filter (where scoped), 0) as scoped,
               coalesce(sum(minutes) filter (where not scoped), 0) as other
        from e group by spent_on
    ), by_client as (
        select c.id, c.name, coalesce(sum(e.minutes) filter (where e.scoped), 0) as scoped,
               coalesce(sum(e.minutes) filter (where not e.scoped), 0) as other, sum(e.minutes) as total
        from e join public.clients c on c.id = e.client_id group by c.id, c.name
    ), by_task as (
        select k.id, k.number, k.title, k.status, c.id as client_id, c.name as client_name,
               coalesce(sum(e.minutes) filter (where e.scoped), 0) as scoped,
               coalesce(sum(e.minutes) filter (where not e.scoped), 0) as other, sum(e.minutes) as total
        from e join public.client_tasks k on k.id = e.task_id join public.clients c on c.id = e.client_id
        group by k.id, k.number, k.title, k.status, c.id, c.name
    ), by_person as (
        select user_id, person, coalesce(sum(minutes) filter (where scoped), 0) as scoped,
               coalesce(sum(minutes) filter (where not scoped), 0) as other, sum(minutes) as total
        from e group by user_id, person
    )
    select jsonb_build_object(
        'scopedMinutes', (select coalesce(sum(minutes) filter (where scoped), 0) from e),
        'otherMinutes', (select coalesce(sum(minutes) filter (where not scoped), 0) from e),
        'entries', (select count(*) from e),
        'byDay', coalesce((select jsonb_agg(jsonb_build_object(
            'day', spent_on, 'scoped', scoped, 'other', other) order by spent_on) from by_day), '[]'),
        'byClient', coalesce((select jsonb_agg(jsonb_build_object(
            'id', id, 'name', name, 'scoped', scoped, 'other', other) order by total desc, name) from by_client), '[]'),
        'byTask', coalesce((select jsonb_agg(jsonb_build_object(
            'id', id, 'number', number, 'title', title, 'status', status, 'clientId', client_id,
            'clientName', client_name, 'scoped', scoped, 'other', other)
            order by total desc, client_name, number) from by_task), '[]'),
        'byPerson', coalesce((select jsonb_agg(jsonb_build_object(
            'id', user_id, 'name', person, 'scoped', scoped, 'other', other)
            order by total desc, person) from by_person), '[]')
    )
$$;

-- The client's activity log also says when its bucket changes
alter type public.activity_area add value 'hours';

alter table public.time_entries enable row level security;
alter table public.time_timers enable row level security;
alter table public.client_hour_buckets enable row level security;

create policy "editors read time entries" on public.time_entries for select to authenticated
    using (public.is_editor());
create policy "people read their own timer" on public.time_timers for select to authenticated
    using (user_id = (select auth.uid()));
create policy "editors read hour buckets" on public.client_hour_buckets for select to authenticated
    using (public.is_editor());

revoke insert, update, delete, truncate on public.time_entries, public.time_timers, public.client_hour_buckets
    from anon, authenticated;
revoke all on public.time_entries, public.time_timers, public.client_hour_buckets from anon;

revoke execute on function public.check_time_task() from public, anon, authenticated;
revoke execute on function public.check_time_day() from public, anon, authenticated;
revoke execute on function public.stop_time_timer(uuid, text, date) from public, anon, authenticated;
revoke execute on function public.client_hours(uuid) from public, anon, authenticated;
revoke execute on function public.time_report(date, date, uuid, uuid) from public, anon, authenticated;
grant execute on function public.stop_time_timer(uuid, text, date) to service_role;
grant execute on function public.client_hours(uuid) to service_role;
grant execute on function public.time_report(date, date, uuid, uuid) to service_role;
