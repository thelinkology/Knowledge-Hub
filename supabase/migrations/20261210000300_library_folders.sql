-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Library folders: each asset sits in a folder path ("Power BI/Templates", '' = the top level), up to four
-- levels. A folder exists while an asset is in it. Scripts imported from a knowledge base start in their
-- file's folder (tools/gl …), which this fills in for those already imported.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

alter table public.library_assets
    add column folder text not null default ''
    constraint library_assets_folder_check check (
        folder = ''
        or (
            char_length(folder) <= 200
            and folder !~ '(^/|/$|//)'
            and folder !~ '(^ | $| /|/ )'
            and folder !~ '[[:cntrl:]]'
            and cardinality(string_to_array(folder, '/')) <= 4
        )
    );

create index library_assets_folder_idx on public.library_assets (folder);

update public.library_assets
set folder = array_to_string((string_to_array(source_path, '/'))[1:least(4, cardinality(string_to_array(source_path, '/')) - 1)], '/')
where source_path is not null and source_path like '%/%' and folder = '';
