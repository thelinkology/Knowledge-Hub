-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Client calendar: the delivery team's dates for a client (meetings, workshops, milestones, deadlines,
-- go-lives). An event is all day (no times) or runs from start_time to end_time, possibly over several days.
-- It may repeat weekly or monthly until a date (the browser lays out the occurrences: utils/calendar).
--
-- Dates and times are wall-clock values as the team entered them (no time zone), so a 10:00 workshop
-- reads 10:00 for everyone. Editors read (like the rest of the client workspace); nobody in the browser
-- writes: the server inserts and updates single rows after checking the person may.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create type public.event_kind as enum ('meeting', 'workshop', 'milestone', 'deadline', 'go_live', 'other');
create type public.event_repeat as enum ('none', 'weekly', 'monthly');

create table public.client_events (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    title text not null check (char_length(btrim(title)) between 2 and 200),
    notes text not null default '' check (char_length(notes) <= 5000),
    kind public.event_kind not null default 'meeting',
    starts_on date not null,
    ends_on date not null,
    -- Both null: all day. Both set: a timed event (on a single day, end after start)
    start_time time,
    end_time time,
    location text not null default '' check (char_length(location) <= 300),
    repeat public.event_repeat not null default 'none',
    -- The last day an occurrence may start (repeating events only, at most two years on)
    repeat_until date,
    created_by uuid references public.profiles (id) on delete set null,
    updated_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint client_events_dates_check check (ends_on >= starts_on and ends_on - starts_on <= 366),
    constraint client_events_times_check check (
        (start_time is null and end_time is null)
        or (start_time is not null and end_time is not null and ends_on = starts_on and end_time > start_time)
    ),
    constraint client_events_repeat_check check (
        (repeat = 'none' and repeat_until is null)
        or (
            repeat <> 'none'
            and repeat_until is not null
            and repeat_until >= starts_on
            and repeat_until - starts_on <= 731
            -- An occurrence ends before the next one starts
            and ends_on - starts_on < case when repeat = 'weekly' then 7 else 28 end
        )
    )
);

create index client_events_client_idx on public.client_events (client_id, starts_on);

create trigger client_events_updated_at before update on public.client_events
    for each row execute function public.set_updated_at();

alter table public.client_events enable row level security;

create policy "editors read events" on public.client_events for select to authenticated
    using (public.is_editor());

revoke insert, update, delete, truncate on public.client_events from anon, authenticated;
revoke all on public.client_events from anon;
