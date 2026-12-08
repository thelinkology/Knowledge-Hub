-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Catch-up for databases that applied an earlier 20261208000100_client_workspace.sql, from before
-- client_files.current_version_id was added. Safe to run where it is already there: nothing changes.
--
--   • client_files.current_version_id (the current version, so listing files reads one version each)
--   • filled in for files that already have versions
--   • add_client_file_version keeps it up to date
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.client_files
    add column if not exists current_version_id uuid references public.client_file_versions (id) on delete set null;

update public.client_files f
set current_version_id = v.id
from public.client_file_versions v
where v.file_id = f.id and v.version = f.current_version and f.current_version_id is null;

create or replace function public.add_client_file_version(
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

revoke execute on function public.add_client_file_version(uuid, uuid, text, text, bigint, text, text, text, text[], integer, uuid)
    from public, anon, authenticated;
grant execute on function public.add_client_file_version(uuid, uuid, text, text, bigint, text, text, text, text[], integer, uuid)
    to service_role;

-- The API learns about the new relationship straight away
notify pgrst, 'reload schema';
