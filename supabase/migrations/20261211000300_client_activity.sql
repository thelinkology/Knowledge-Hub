-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Client activity log: what happened on a client, newest first (a task moved, a comment, an issue
-- reported, a file uploaded, a decision agreed, an event added …). The server writes one row per change,
-- after the change itself (server/actions/activity: recordActivity), so a failed write never blocks the work.
--
-- Rows about the issue log are shared with the client (shared_with_client): a viewer assigned to the
-- client reads those, and only those. Editors read everything. `mentions` holds the people a comment
-- @mentioned, for "Show mentioned only". `subject_id` has no foreign key: the activity outlives what it
-- describes (a deleted task's history stays readable through subject_label and details).
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create type public.activity_area as enum ('task', 'issue', 'file', 'decision', 'event', 'build');

create table public.client_activity (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    actor_id uuid references public.profiles (id) on delete set null,
    area public.activity_area not null,
    -- created, status_changed, commented, uploaded … (@types/activity/Activity.ts)
    action text not null check (action ~ '^[a-z][a-z_]{1,39}$'),
    subject_id uuid,
    -- What it was about, as shown: T-012, ISS-003, docs/spec.md, v02 …
    subject_label text not null default '' check (char_length(subject_label) <= 300),
    details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8000),
    mentions uuid[] not null default '{}' check (cardinality(mentions) <= 50),
    shared_with_client boolean not null default false,
    created_at timestamptz not null default now()
);

create index client_activity_client_idx on public.client_activity (client_id, created_at desc);
create index client_activity_subject_idx on public.client_activity (subject_id, created_at desc)
    where subject_id is not null;

alter table public.client_activity enable row level security;

create policy "read activity" on public.client_activity for select to authenticated
    using (public.is_editor() or (shared_with_client and public.can_read_client(client_id)));

revoke insert, update, delete, truncate on public.client_activity from anon, authenticated;
revoke all on public.client_activity from anon;
