-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Knowledge Hub — client workspace: agent instructions, builds and files, decision log
--
--   • Agent instructions (Copilot Studio / Claude) come in two layers per product: the general
--     instructions (client_id null, administrators) and each client's additional instructions. Every save
--     is a numbered version; restoring an old one saves it again as a new version.
--   • Each client has its own folder in the private 'client-files' bucket: <client id>/project/… for
--     project-level files (sync material in project/sync/…, editors only) and <client id>/builds/<tag>/…
--     for each numbered build (v01, v02 …: scripts/, pbip/, docs/, tests/, BUILD_MANIFEST.md).
--     A file keeps every uploaded version; storage objects are never overwritten, so any version can be
--     made current again. A delivered build is frozen.
--   • The decision log is a table (D-001, D-002 … per client); every change is a numbered version that can
--     be restored. Decisions are withdrawn or superseded, never deleted.
--   • Writes come from the server only (after it has authorised the person); the browser roles read
--     nothing here except editors, through RLS. Client viewers never see a client's workspace.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

-- ── Agent instructions ────────────────────────────────────────────────────────────────────────────

create table public.agent_instructions (
    id uuid primary key default gen_random_uuid(),
    product_id uuid not null references public.products (id) on delete cascade,
    -- null = the general instructions for the product; otherwise that client's additional instructions
    client_id uuid references public.clients (id) on delete cascade,
    body text not null default '' check (char_length(body) <= 200000),
    version integer not null default 0 check (version >= 0),
    updated_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique nulls not distinct (product_id, client_id)
);

create index agent_instructions_client_idx on public.agent_instructions (client_id);

create trigger agent_instructions_updated_at before update on public.agent_instructions
    for each row execute function public.set_updated_at();

create table public.agent_instruction_revisions (
    id uuid primary key default gen_random_uuid(),
    instructions_id uuid not null references public.agent_instructions (id) on delete cascade,
    version integer not null check (version > 0),
    body text not null,
    -- What changed and why ("C2: approval levels"), optional
    note text not null default '' check (char_length(note) <= 300),
    saved_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    unique (instructions_id, version)
);

-- Saves one layer of instructions (creating it on first save) and snapshots it as a new version.
-- p_expected_version: the version the editor started from (0 = not saved yet); null skips the check.
create function public.save_agent_instructions(
    p_product_id uuid,
    p_client_id uuid,
    p_body text,
    p_note text,
    p_saved_by uuid,
    p_expected_version integer
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    v_row public.agent_instructions;
    v_version integer;
begin
    insert into public.agent_instructions (product_id, client_id)
    values (p_product_id, p_client_id)
    on conflict (product_id, client_id) do nothing;

    select * into v_row from public.agent_instructions
    where product_id = p_product_id and client_id is not distinct from p_client_id
    for update;

    if p_expected_version is not null and v_row.version <> p_expected_version then
        raise exception 'INSTRUCTIONS_CHANGED';
    end if;

    v_version := v_row.version + 1;
    update public.agent_instructions
    set body = coalesce(p_body, ''), version = v_version, updated_by = p_saved_by
    where id = v_row.id;

    insert into public.agent_instruction_revisions (instructions_id, version, body, note, saved_by)
    values (v_row.id, v_version, coalesce(p_body, ''), coalesce(p_note, ''), p_saved_by);

    return v_version;
end $$;

-- ── Builds ────────────────────────────────────────────────────────────────────────────────────────

create type public.build_status as enum ('in_progress', 'delivered', 'superseded');

create table public.client_builds (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    product_id uuid references public.products (id) on delete set null,
    tag text not null check (tag ~ '^v[0-9]{2,3}$'),
    summary text not null default '' check (char_length(summary) <= 500),
    status public.build_status not null default 'in_progress',
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, tag)
);

create trigger client_builds_updated_at before update on public.client_builds
    for each row execute function public.set_updated_at();

-- ── Files (one folder per client in the 'client-files' bucket) ────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('client-files', 'client-files', false, 52428800, null)
on conflict (id) do nothing;

create table public.client_files (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    -- null = a project-level file (sync material, project docs); otherwise a file of that build
    build_id uuid references public.client_builds (id) on delete cascade,
    -- Relative to its folder: "scripts/01_gl_build.sql", "BUILD_MANIFEST.md", "sync/schema_dump.sql".
    -- Segments are letters, digits, '.', '_', '-' and never start with '.' (no "..", no hidden files).
    path text not null check (
        char_length(path) between 1 and 300
        and path ~ '^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*)*$'
    ),
    -- Sync material (schema dumps, live definitions, the client's PBIX, transcripts, HAR traces)
    is_sync boolean generated always as (build_id is null and path like 'sync/%') stored,
    current_version integer not null default 0 check (current_version >= 0),
    -- Deleted files keep their versions and can be brought back
    deleted_at timestamptz,
    created_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique nulls not distinct (client_id, build_id, path)
);

create index client_files_build_idx on public.client_files (build_id);

create trigger client_files_updated_at before update on public.client_files
    for each row execute function public.set_updated_at();

create table public.client_file_versions (
    id uuid primary key default gen_random_uuid(),
    file_id uuid not null references public.client_files (id) on delete cascade,
    version integer not null check (version > 0),
    -- Several versions share an object when one was restored; objects are never overwritten
    storage_path text not null check (char_length(storage_path) <= 500),
    size_bytes bigint not null check (size_bytes > 0),
    sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
    -- What the bytes are ('text', 'zip', 'binary' …); downloads are always served as attachments
    content_kind text not null default 'binary' check (char_length(content_kind) <= 20),
    note text not null default '' check (char_length(note) <= 300),
    -- Things the uploader was told (e.g. a HAR trace: rotate the key, delete once the cause is recorded)
    warnings text[] not null default '{}',
    -- The version this one restored, or null for an upload
    restored_from integer,
    uploaded_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    unique (file_id, version)
);

create index client_file_versions_storage_idx on public.client_file_versions (storage_path);

-- The current version, so listing files reads one version each
alter table public.client_files
    add column current_version_id uuid references public.client_file_versions (id) on delete set null;

-- Adds a version to a file (creating the file on first upload, bringing it back if it was deleted) and
-- makes it current. Returns { "fileId", "version" }. A delivered or superseded build is frozen.
create function public.add_client_file_version(
    p_client_id uuid,
    p_build_id uuid,
    p_path text,
    p_storage_path text,
    p_size_bytes bigint,
    p_sha256 text,
    p_content_kind text,
    p_note text,
    p_warnings text[],
    p_restored_from integer,
    p_uploaded_by uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
    v_build public.client_builds;
    v_file public.client_files;
    v_version integer;
    v_version_id uuid;
begin
    if p_build_id is not null then
        select * into v_build from public.client_builds where id = p_build_id and client_id = p_client_id for share;
        if not found then raise exception 'BUILD_NOT_FOUND'; end if;
        if v_build.status <> 'in_progress' then raise exception 'BUILD_FROZEN'; end if;
    end if;

    insert into public.client_files (client_id, build_id, path, created_by)
    values (p_client_id, p_build_id, p_path, p_uploaded_by)
    on conflict (client_id, build_id, path) do nothing;

    select * into v_file from public.client_files
    where client_id = p_client_id and build_id is not distinct from p_build_id and path = p_path
    for update;

    v_version := v_file.current_version + 1;
    insert into public.client_file_versions (
        file_id, version, storage_path, size_bytes, sha256, content_kind, note, warnings, restored_from, uploaded_by
    ) values (
        v_file.id, v_version, p_storage_path, p_size_bytes, p_sha256, coalesce(p_content_kind, 'binary'),
        coalesce(p_note, ''), coalesce(p_warnings, '{}'), p_restored_from, p_uploaded_by
    ) returning id into v_version_id;
    update public.client_files
    set current_version = v_version, current_version_id = v_version_id, deleted_at = null
    where id = v_file.id;

    return jsonb_build_object('fileId', v_file.id, 'version', v_version);
end $$;

-- ── Decision log ──────────────────────────────────────────────────────────────────────────────────

create type public.decision_status as enum ('open', 'agreed', 'superseded', 'withdrawn');

create table public.client_decisions (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete cascade,
    -- D-001, D-002 … per client, assigned by save_client_decision
    number integer not null check (number > 0),
    title text not null check (char_length(title) between 2 and 200),
    details text not null default '' check (char_length(details) <= 20000),
    -- Who decided (names or roles; use placeholders for the client's people in examples)
    decided_by text not null default '' check (char_length(decided_by) <= 200),
    decided_on date,
    -- Where it was decided: "Review call 3 Dec, change list C2", "Email from the client's FP&A lead"
    source text not null default '' check (char_length(source) <= 300),
    status public.decision_status not null default 'agreed',
    build_id uuid references public.client_builds (id) on delete set null,
    version integer not null default 1 check (version > 0),
    created_by uuid references public.profiles (id) on delete set null,
    updated_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (client_id, number)
);

create trigger client_decisions_updated_at before update on public.client_decisions
    for each row execute function public.set_updated_at();

create table public.client_decision_revisions (
    id uuid primary key default gen_random_uuid(),
    decision_id uuid not null references public.client_decisions (id) on delete cascade,
    version integer not null check (version > 0),
    title text not null,
    details text not null,
    decided_by text not null,
    decided_on date,
    source text not null,
    status public.decision_status not null,
    build_id uuid,
    saved_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    unique (decision_id, version)
);

-- Adds a decision (p_decision_id null: takes the client's next number) or changes one, and snapshots
-- it as a new version. p_fields: title, details, decidedBy, decidedOn, source, status, buildId.
-- Returns the decision's id.
create function public.save_client_decision(
    p_client_id uuid,
    p_decision_id uuid,
    p_fields jsonb,
    p_saved_by uuid,
    p_expected_version integer
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    v_row public.client_decisions;
    v_number integer;
begin
    if p_decision_id is null then
        -- One writer at a time per client, so numbers never collide
        perform 1 from public.clients where id = p_client_id for update;
        if not found then raise exception 'CLIENT_NOT_FOUND'; end if;
        select coalesce(max(number), 0) + 1 into v_number from public.client_decisions where client_id = p_client_id;
        insert into public.client_decisions (
            client_id, number, title, details, decided_by, decided_on, source, status, build_id, created_by, updated_by
        ) values (
            p_client_id, v_number, p_fields ->> 'title', coalesce(p_fields ->> 'details', ''),
            coalesce(p_fields ->> 'decidedBy', ''), (p_fields ->> 'decidedOn')::date,
            coalesce(p_fields ->> 'source', ''), coalesce((p_fields ->> 'status')::public.decision_status, 'agreed'),
            (p_fields ->> 'buildId')::uuid, p_saved_by, p_saved_by
        ) returning * into v_row;
    else
        select * into v_row from public.client_decisions
        where id = p_decision_id and client_id = p_client_id for update;
        if not found then raise exception 'DECISION_NOT_FOUND'; end if;
        if p_expected_version is not null and v_row.version <> p_expected_version then
            raise exception 'DECISION_CHANGED';
        end if;
        update public.client_decisions set
            title = coalesce(p_fields ->> 'title', title),
            details = coalesce(p_fields ->> 'details', details),
            decided_by = coalesce(p_fields ->> 'decidedBy', decided_by),
            decided_on = case when p_fields ? 'decidedOn' then (p_fields ->> 'decidedOn')::date else decided_on end,
            source = coalesce(p_fields ->> 'source', source),
            status = coalesce((p_fields ->> 'status')::public.decision_status, status),
            build_id = case when p_fields ? 'buildId' then (p_fields ->> 'buildId')::uuid else build_id end,
            version = version + 1,
            updated_by = p_saved_by
        where id = v_row.id
        returning * into v_row;
    end if;

    insert into public.client_decision_revisions (
        decision_id, version, title, details, decided_by, decided_on, source, status, build_id, saved_by
    ) values (
        v_row.id, v_row.version, v_row.title, v_row.details, v_row.decided_by, v_row.decided_on, v_row.source,
        v_row.status, v_row.build_id, p_saved_by
    );
    return v_row.id;
end $$;

-- ── Access: editors read, nobody in the browser writes ────────────────────────────────────────────

alter table public.agent_instructions enable row level security;
alter table public.agent_instruction_revisions enable row level security;
alter table public.client_builds enable row level security;
alter table public.client_files enable row level security;
alter table public.client_file_versions enable row level security;
alter table public.client_decisions enable row level security;
alter table public.client_decision_revisions enable row level security;

create policy "editors read instructions" on public.agent_instructions for select to authenticated
    using (public.is_editor());
create policy "editors read instruction revisions" on public.agent_instruction_revisions for select to authenticated
    using (public.is_editor());
create policy "editors read builds" on public.client_builds for select to authenticated
    using (public.is_editor());
create policy "editors read client files" on public.client_files for select to authenticated
    using (public.is_editor());
create policy "editors read client file versions" on public.client_file_versions for select to authenticated
    using (public.is_editor());
create policy "editors read decisions" on public.client_decisions for select to authenticated
    using (public.is_editor());
create policy "editors read decision revisions" on public.client_decision_revisions for select to authenticated
    using (public.is_editor());

revoke insert, update, delete, truncate on
    public.agent_instructions, public.agent_instruction_revisions, public.client_builds, public.client_files,
    public.client_file_versions, public.client_decisions, public.client_decision_revisions
from anon, authenticated;
revoke all on
    public.agent_instructions, public.agent_instruction_revisions, public.client_builds, public.client_files,
    public.client_file_versions, public.client_decisions, public.client_decision_revisions
from anon;

revoke execute on function public.save_agent_instructions(uuid, uuid, text, text, uuid, integer)
    from public, anon, authenticated;
revoke execute on function public.add_client_file_version(uuid, uuid, text, text, bigint, text, text, text, text[], integer, uuid)
    from public, anon, authenticated;
revoke execute on function public.save_client_decision(uuid, uuid, jsonb, uuid, integer)
    from public, anon, authenticated;
grant execute on function public.save_agent_instructions(uuid, uuid, text, text, uuid, integer) to service_role;
grant execute on function public.add_client_file_version(uuid, uuid, text, text, bigint, text, text, text, text[], integer, uuid)
    to service_role;
grant execute on function public.save_client_decision(uuid, uuid, jsonb, uuid, integer) to service_role;
