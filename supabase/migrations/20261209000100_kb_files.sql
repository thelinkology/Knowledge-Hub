-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- A product knowledge base's files, exactly as imported (every file: Markdown, scripts, HTML, CSV,
-- images), so Claude Code works from the hub and nothing else
--
--   • The articles and library scripts the import makes are for people and Copilot Studio to read: titles,
--     summaries and links are rewritten, front matter is dropped, other files are left out. The generators
--     in a knowledge base need the files themselves, in their folders.
--   • kb_files: one row per file of a product's knowledge base (its path, SHA-256 and size). Replaced as
--     a whole by each import (scripts/import-kb.mjs): files no longer in the knowledge base are removed.
--   • The bytes live in the private 'kb-files' bucket at <product id>/<sha256>: the same content is stored
--     once, and an unchanged file is never uploaded again.
--   • Read by consultants' personal keys only (GET /api/v1/knowledge/kb/<product>: a manifest with
--     short-lived download links), written by administrators' imports only. Nothing in the browser.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kb-files', 'kb-files', false, 52428800, null)
on conflict (id) do nothing;

create table public.kb_files (
    id uuid primary key default gen_random_uuid(),
    product_id uuid not null references public.products (id) on delete cascade,
    -- Relative to the knowledge base: "tools/gl/gen_v2_sql.py". The same rules as client files: segments
    -- are letters, digits, '.', '_', '-' and never start with '.' (no "..", no hidden files).
    path text not null check (
        char_length(path) between 1 and 300
        and path ~ '^[A-Za-z0-9_][A-Za-z0-9._-]*(/[A-Za-z0-9_][A-Za-z0-9._-]*)*$'
    ),
    sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
    size_bytes bigint not null check (size_bytes >= 0),
    -- What the bytes are ('text', 'zip', 'binary'), as checked on import
    content_kind text not null default 'binary' check (char_length(content_kind) <= 20),
    imported_by uuid references public.profiles (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (product_id, path)
);

create index kb_files_sha_idx on public.kb_files (product_id, sha256);

create trigger kb_files_updated_at before update on public.kb_files
    for each row execute function public.set_updated_at();

-- ── An import, in one transaction ─────────────────────────────────────────────────────────────────
-- The product's files become exactly p_files ([{ path, sha256, sizeBytes, contentKind }], the whole knowledge
-- base, checked by the server first): new paths are added, changed ones updated, the rest removed. A file that
-- didn't change keeps its row (and its updated_at, so "imported at" stays true). Returns the removed paths.

create function public.replace_kb_files(p_product_id uuid, p_files jsonb, p_imported_by uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_removed text[];
begin
    -- One statement: the delete and the upsert touch different rows and run together, or not at all
    with incoming as (
        select f->>'path' as path,
               f->>'sha256' as sha256,
               (f->>'sizeBytes')::bigint as size_bytes,
               coalesce(nullif(f->>'contentKind', ''), 'binary') as content_kind
        from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) as f
    ),
    gone as (
        delete from public.kb_files k
        where k.product_id = p_product_id
          and not exists (select 1 from incoming i where i.path = k.path)
        returning k.path
    ),
    saved as (
        insert into public.kb_files (product_id, path, sha256, size_bytes, content_kind, imported_by)
        select p_product_id, i.path, i.sha256, i.size_bytes, i.content_kind, p_imported_by from incoming i
        on conflict (product_id, path) do update
            set sha256 = excluded.sha256,
                size_bytes = excluded.size_bytes,
                content_kind = excluded.content_kind,
                imported_by = excluded.imported_by
            where public.kb_files.sha256 is distinct from excluded.sha256
               or public.kb_files.size_bytes is distinct from excluded.size_bytes
        returning 1
    )
    select coalesce(array_agg(path order by path), '{}') into v_removed from gone;

    return jsonb_build_object('removed', to_jsonb(v_removed));
end $$;

-- ── Access: the server only (the agent API and the import) ───────────────────────────────────────

alter table public.kb_files enable row level security;

revoke all on public.kb_files from anon, authenticated;

revoke execute on function public.replace_kb_files(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.replace_kb_files(uuid, jsonb, uuid) to service_role;
