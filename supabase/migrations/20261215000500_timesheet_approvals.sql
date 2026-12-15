-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Timesheet approvals: a person submits their week, an approver approves it or sends it back with a reason.
--
--   no row     not submitted: the person changes their hours freely
--   pending    submitted: the week's hours are locked; the person may withdraw it (the row goes)
--   approved   locked for good, unless an approver sends it back
--   returned   sent back with a note: the person changes it and submits again (a new row)
--
-- Each submission is a new row, so approving by id can only approve what the approver looked at. The entries of a
-- submission carry its id. The lock is a trigger on time_entries: it holds for the timer and for administrators too.
-- `scoped` hours come out of the client's bucket when they are logged, whatever their approval.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select role in ('admin', 'approver') from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select role in ('editor', 'admin', 'approver') from public.profiles where id = auth.uid()), false)
$$;

create type public.timesheet_status as enum ('pending', 'approved', 'returned');

create table public.timesheets (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references public.profiles (id) on delete set null,
    -- Who it was when submitted: shown once their account is gone
    person_name text not null check (char_length(btrim(person_name)) between 1 and 200),
    week_start date not null check (extract(isodow from week_start) = 1),
    status public.timesheet_status not null default 'pending',
    submitted_at timestamptz not null default now(),
    decided_by uuid references public.profiles (id) on delete set null,
    decided_by_name text,
    decided_at timestamptz,
    -- The approver's words: why it was sent back
    note text not null default '' check (char_length(note) <= 500),
    unique (user_id, week_start),
    constraint timesheets_decided_check check ((status = 'pending') = (decided_at is null))
);

create index timesheets_status_idx on public.timesheets (status, week_start);
create index timesheets_decided_by_idx on public.timesheets (decided_by);

alter table public.time_entries add column timesheet_id uuid references public.timesheets (id) on delete set null;
create index time_entries_timesheet_idx on public.time_entries (timesheet_id);

-- Hours in a week that is pending or approved don't change: not added, edited, moved in or out, or deleted
create function public.check_time_week() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    v_status public.timesheet_status;
begin
    -- Deleting a client takes its hours with it, approved or not
    if tg_op = 'DELETE' and not exists (select 1 from public.clients where id = old.client_id) then
        return old;
    end if;
    -- One writer at a time per person, so an entry can't slip into a week while it is being submitted
    if tg_op = 'DELETE' then
        perform pg_advisory_xact_lock(hashtextextended('timesheet:' || coalesce(old.user_id::text, ''), 0));
    else
        perform pg_advisory_xact_lock(hashtextextended('timesheet:' || coalesce(new.user_id::text, ''), 0));
    end if;

    if tg_op <> 'INSERT' then
        select status into v_status from public.timesheets where id = old.timesheet_id and status <> 'returned';
    end if;
    if v_status is null and tg_op <> 'DELETE' then
        select status into v_status from public.timesheets
        where user_id = new.user_id and week_start = date_trunc('week', new.spent_on)::date and status <> 'returned';
    end if;
    if v_status = 'pending' then raise exception 'TIME_WEEK_PENDING'; end if;
    if v_status = 'approved' then raise exception 'TIME_WEEK_APPROVED'; end if;
    return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger time_entries_week
    before insert or delete or update of client_id, task_id, spent_on, minutes, note, scoped on public.time_entries
    for each row execute function public.check_time_week();

-- Sends the person's week (its Monday) to the approvers, with every entry in it. Returns the timesheet's id.
create function public.submit_timesheet(p_user_id uuid, p_person_name text, p_week_start date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_id uuid;
begin
    perform pg_advisory_xact_lock(hashtextextended('timesheet:' || p_user_id::text, 0));
    delete from public.timesheets where user_id = p_user_id and week_start = p_week_start and status = 'returned';
    if exists (select 1 from public.timesheets where user_id = p_user_id and week_start = p_week_start) then
        raise exception 'TIMESHEET_SUBMITTED';
    end if;
    insert into public.timesheets (user_id, person_name, week_start)
    values (p_user_id, p_person_name, p_week_start) returning id into v_id;
    update public.time_entries set timesheet_id = v_id
    where user_id = p_user_id and spent_on between p_week_start and p_week_start + 6;
    if not found then raise exception 'TIMESHEET_EMPTY'; end if;
    return v_id;
end $$;

-- Timesheets with their hours, for approvers: those with a status (the longest waiting first, or the latest decided
-- first), or the one with an id
create function public.list_timesheets(p_status public.timesheet_status, p_id uuid, p_offset integer, p_limit integer)
returns table (
    id uuid, user_id uuid, person_name text, week_start date, status public.timesheet_status,
    submitted_at timestamptz, decided_by_name text, decided_at timestamptz, note text,
    scoped_minutes bigint, other_minutes bigint, total bigint
)
language sql stable security definer set search_path = '' as $$
    with page as (
        select t.*, count(*) over () as total from public.timesheets t
        where (p_status is null or t.status = p_status) and (p_id is null or t.id = p_id)
        order by t.decided_at desc nulls last, t.submitted_at, t.id
        offset p_offset limit p_limit
    )
    select t.id, t.user_id, coalesce(p.display_name, t.person_name), t.week_start, t.status, t.submitted_at,
           t.decided_by_name, t.decided_at, t.note, e.scoped, e.other, t.total
    from page t
    left join public.profiles p on p.id = t.user_id
    cross join lateral (
        select coalesce(sum(x.minutes) filter (where x.scoped), 0)::bigint as scoped,
               coalesce(sum(x.minutes) filter (where not x.scoped), 0)::bigint as other
        from public.time_entries x where x.timesheet_id = t.id
    ) e
    order by t.decided_at desc nulls last, t.submitted_at, t.id
$$;

alter table public.timesheets enable row level security;
create policy "editors read timesheets" on public.timesheets for select to authenticated using (public.is_editor());
revoke insert, update, delete, truncate on public.timesheets from anon, authenticated;
revoke all on public.timesheets from anon;

revoke execute on function public.check_time_week() from public, anon, authenticated;
revoke execute on function public.submit_timesheet(uuid, text, date) from public, anon, authenticated;
revoke execute on function public.list_timesheets(public.timesheet_status, uuid, integer, integer)
    from public, anon, authenticated;
grant execute on function public.submit_timesheet(uuid, text, date) to service_role;
grant execute on function public.list_timesheets(public.timesheet_status, uuid, integer, integer) to service_role;
