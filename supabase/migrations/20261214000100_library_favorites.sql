-- ════════════════════════════════════════════════════════════════════════════════════════════════
-- Library favorites: the assets a person has starred, so they follow them to every browser they sign in on.
-- Personal: each person reads only their own rows; nobody in the browser writes (the server adds and removes
-- them after its checks). Gone with the person or the asset.
-- ════════════════════════════════════════════════════════════════════════════════════════════════

create table public.library_favorites (
    user_id uuid not null references public.profiles (id) on delete cascade,
    asset_id uuid not null references public.library_assets (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, asset_id)
);

-- Deleting an asset removes its stars
create index library_favorites_asset_idx on public.library_favorites (asset_id);

alter table public.library_favorites enable row level security;

create policy "people read their own favorites" on public.library_favorites for select to authenticated
    using (user_id = auth.uid());

revoke insert, update, delete, truncate on public.library_favorites from anon, authenticated;
revoke all on public.library_favorites from anon;
