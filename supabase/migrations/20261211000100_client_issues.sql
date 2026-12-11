-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Client issue log: problems a client reports (ISS-001, ISS-002 … per client), each with labels, a status, a
-- priority, the team members working on it, a due date, a comment thread and attachments.
--
-- Unlike the rest of the client workspace, the issue log is shared with the client: a viewer assigned to the
-- client (client_members) reads its issues, comments and attachments, and reports issues, comments and attaches
-- files through the server. Editors and administrators read every client's. Nobody in the browser writes:
-- the server calls save_client_issue and adds comments and attachments after checking the person may.
-- Attachments are stored in the private 'client-files' bucket under <client>/issues/<issue>/.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create type public.issue_status as enum ('open', 'in_progress', 'waiting_on_client', 'resolved', 'closed');
create type public.issue_priority as enum ('low', 'normal', 'high', 'urgent');

create table public.client_issues (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    -- ISS-001, ISS-002 … per client, assigned by save_client_issue
    number integer not null check (number > 0),
    title text not null check (char_length(btrim(title)) between 3 and 200),
    -- Markdown
    description text not null default '' check (char_length(description) <= 20000),
    status public.issue_status not null default 'open',
    priority public.issue_priority not null default 'normal',
    labels text[] not null default '{}' check (
        labels <@ array['bug', 'live_issue', 'data', 'performance', 'access', 'change_request', 'question']::text[]
        and cardinality(labels) <= 7
    ),
    due_on date,
    reported_by uuid references public.profiles (id) on delete set null,
    updated_by uuid references public.profiles (id) on delete set null,
    -- When it was last resolved or closed (null while it is being worked on)
    resolved_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, number)
);

create index client_issues_client_idx on public.client_issues (client_id, status, number desc);

create trigger client_issues_updated_at before update on public.client_issues
    for each row execute function public.set_updated_at();

-- The team members working on the issue (editors and administrators; the server checks)
create table public.client_issue_assignees (
    issue_id uuid not null references public.client_issues (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    primary key (issue_id, user_id)
);

create index client_issue_assignees_user_idx on public.client_issue_assignees (user_id);

-- The conversation with the client, oldest first. Removed by its author (or an administrator); never edited.
create table public.client_issue_comments (
    id uuid primary key default gen_random_uuid(),
    issue_id uuid not null references public.client_issues (id) on delete cascade,
    author_id uuid references public.profiles (id) on delete set null,
    body text not null check (char_length(btrim(body)) between 1 and 5000),
    created_at timestamptz not null default now()
);

create index client_issue_comments_issue_idx on public.client_issue_comments (issue_id, created_at);

-- Screenshots, exports and logs attached to the issue
create table public.client_issue_attachments (
    id uuid primary key default gen_random_uuid(),
    issue_id uuid not null references public.client_issues (id) on delete cascade,
    storage_path text not null unique check (char_length(storage_path) <= 400),
    file_name text not null check (char_length(file_name) between 1 and 200),
    size_bytes bigint not null check (size_bytes > 0),
    -- text / binary / zip (utils/clientFiles contentKindOf)
    content_kind text not null check (content_kind in ('text', 'binary', 'zip')),
    uploaded_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now()
);

create index client_issue_attachments_issue_idx on public.client_issue_attachments (issue_id, created_at);

-- Reports an issue (p_issue_id null: the client's next number) or changes one. p_fields: title, description,
-- status, priority, labels (array), dueOn; a field left out keeps its value. p_assignee_ids null keeps the
-- assignees; otherwise they become exactly p_assignee_ids. Returns the issue's id.
create function public.save_client_issue(
    p_client_id uuid,
    p_issue_id uuid,
    p_fields jsonb,
    p_assignee_ids uuid[],
    p_saved_by uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_id uuid;
    v_old public.client_issues;
    v_status public.issue_status;
    v_labels text[];
begin
    -- One writer at a time per client, so numbers never collide
    perform 1 from public.clients where id = p_client_id for update;
    if not found then raise exception 'CLIENT_NOT_FOUND'; end if;

    if p_fields ? 'labels' then
        select coalesce(array_agg(distinct value order by value), '{}') into v_labels
        from jsonb_array_elements_text(p_fields -> 'labels');
    end if;

    if p_issue_id is null then
        v_status := coalesce((p_fields ->> 'status')::public.issue_status, 'open');
        insert into public.client_issues (
            client_id, number, title, description, status, priority, labels, due_on, reported_by, updated_by, resolved_at
        ) values (
            p_client_id,
            coalesce((select max(number) from public.client_issues where client_id = p_client_id), 0) + 1,
            p_fields ->> 'title',
            coalesce(p_fields ->> 'description', ''),
            v_status,
            coalesce((p_fields ->> 'priority')::public.issue_priority, 'normal'),
            coalesce(v_labels, '{}'),
            (p_fields ->> 'dueOn')::date,
            p_saved_by,
            p_saved_by,
            case when v_status in ('resolved', 'closed') then now() end
        ) returning id into v_id;
    else
        select * into v_old from public.client_issues where id = p_issue_id and client_id = p_client_id for update;
        if not found then raise exception 'ISSUE_NOT_FOUND'; end if;
        v_status := coalesce((p_fields ->> 'status')::public.issue_status, v_old.status);
        update public.client_issues set
            title = coalesce(p_fields ->> 'title', title),
            description = coalesce(p_fields ->> 'description', description),
            status = v_status,
            priority = coalesce((p_fields ->> 'priority')::public.issue_priority, priority),
            labels = coalesce(v_labels, labels),
            due_on = case when p_fields ? 'dueOn' then (p_fields ->> 'dueOn')::date else due_on end,
            resolved_at = case
                when v_status not in ('resolved', 'closed') then null
                when v_old.status in ('resolved', 'closed') then resolved_at
                else now()
            end,
            updated_by = p_saved_by
        where id = p_issue_id;
        v_id := p_issue_id;
    end if;

    if p_assignee_ids is not null then
        delete from public.client_issue_assignees where issue_id = v_id and user_id <> all (p_assignee_ids);
        insert into public.client_issue_assignees (issue_id, user_id)
        select v_id, unnest(p_assignee_ids)
        on conflict do nothing;
    end if;

    return v_id;
end $$;

alter table public.client_issues enable row level security;
alter table public.client_issue_assignees enable row level security;
alter table public.client_issue_comments enable row level security;
alter table public.client_issue_attachments enable row level security;

-- Editors read every client's issues; a viewer reads those of the clients they're assigned to
create policy "read issues" on public.client_issues for select to authenticated
    using (public.can_read_client(client_id));
create policy "read issue assignees" on public.client_issue_assignees for select to authenticated
    using (exists (select 1 from public.client_issues i where i.id = issue_id and public.can_read_client(i.client_id)));
create policy "read issue comments" on public.client_issue_comments for select to authenticated
    using (exists (select 1 from public.client_issues i where i.id = issue_id and public.can_read_client(i.client_id)));
create policy "read issue attachments" on public.client_issue_attachments for select to authenticated
    using (exists (select 1 from public.client_issues i where i.id = issue_id and public.can_read_client(i.client_id)));

revoke insert, update, delete, truncate on
    public.client_issues, public.client_issue_assignees, public.client_issue_comments, public.client_issue_attachments
from anon, authenticated;
revoke all on
    public.client_issues, public.client_issue_assignees, public.client_issue_comments, public.client_issue_attachments
from anon;

revoke execute on function public.save_client_issue(uuid, uuid, jsonb, uuid[], uuid) from public, anon, authenticated;
grant execute on function public.save_client_issue(uuid, uuid, jsonb, uuid[], uuid) to service_role;
