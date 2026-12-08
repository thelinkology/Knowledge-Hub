-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Product knowledge bases imported from files (e.g. the Acterys KB, kept as Markdown + scripts)
--
--   • collections.source: the product code of an imported knowledge base (one collection per product).
--     Its folders become the table of contents; its Markdown files become articles.
--   • collections.locked: only administrators change a locked collection or its articles (checked in
--     server/actions/knowledge). The files stay the source of truth: change them, then import again.
--   • articles.source_path / library_assets.source_path: the file an item was imported from
--     ("power_bi/pbip_generation.md"; a folder ends in "/"). Importing again updates the same item as a
--     new version, so every import can be rolled back like any edit.
-- Imported items start as drafts: published shared knowledge is read by every client's viewers and by
-- Copilot Studio, so an administrator decides what to publish.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.collections
    add column locked boolean not null default false,
    add column source text check (source is null or source ~ '^[a-z0-9][a-z0-9_-]{0,39}$');

create unique index collections_source_key on public.collections (source) where source is not null;

-- A relative path: no leading slash, no backslashes, no "..", no control characters
alter table public.articles
    add column source_path text check (
        source_path is null
        or (char_length(source_path) between 1 and 300 and source_path !~ '(^/|\\|(^|/)\.\.(/|$)|[[:cntrl:]])')
    );

create unique index articles_source_key on public.articles (collection_id, source_path)
    where source_path is not null;

alter table public.library_assets
    add column source_path text check (
        source_path is null
        or (char_length(source_path) between 1 and 300 and source_path !~ '(^/|\\|(^|/)\.\.(/|$)|[[:cntrl:]])')
    );

create unique index library_assets_source_key on public.library_assets (product_id, source_path)
    where source_path is not null;
