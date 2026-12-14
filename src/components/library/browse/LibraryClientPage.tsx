'use client'

import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Input from '@/components/ui/Input'
import Segment from '@/components/ui/Segment'
import Select from '@/components/ui/Select'
import Tabs from '@/components/ui/Tabs'
import PageHeader from '@/components/shared/PageHeader'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import AssetFileTile, { ASSET_TILE_GRID } from '@/components/library/AssetFileTile'
import AssetFolderView, { AssetRow } from '@/components/library/browse/AssetFolderView'
import AssetTileShelf from '@/components/library/browse/AssetTileShelf'
import NewAssetDialog from '../NewAssetDialog'
import navigationIcon, { AddIcon, FavoriteIcon, GridViewIcon, ListViewIcon, SearchIcon } from '@/configs/icons.config'
import { homePath } from '@/configs/app.config'
import { useProductsStore } from '@/stores/AppStores'
import { useAssetFavoritesStore, useClientOptionsStore, useLibraryStore } from '@/stores/LibraryStores'
import { ASSET_KINDS, assetKindIcon, assetKindLabel, assetKindPlural, type AssetKind } from '@/@types/library/Asset'
import useSession from '@/utils/hooks/useSession'
import useDebouncedValue from '@/utils/hooks/useDebouncedValue'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import classNames from '@/utils/classNames'

const ALL = 'all'
const FAVORITES = 'favorites'
/** Tiles on the Favorites and Recently updated shelves (about one row on a wide screen) */
const SHELF_SIZE = 8

/** Search box that updates the store's query after typing pauses */
function LibrarySearch() {
    const setQuery = useLibraryStore((s) => s.setQuery)
    const storeQuery = useLibraryStore((s) => s.query.q)
    const [text, setText] = useState(storeQuery)
    const debounced = useDebouncedValue(text.trim(), 350)
    useEffect(() => {
        if (useLibraryStore.getState().query.q !== debounced) setQuery({ q: debounced })
    }, [debounced, setQuery])

    return (
        <div className="w-full lg:max-w-sm">
            <label htmlFor="library-search" className="sr-only">
                Search the library
            </label>
            <Input
                id="library-search"
                size="sm"
                type="search"
                prefix={<SearchIcon className="text-lg text-gray-400" />}
                placeholder="Search titles and summaries"
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
        </div>
    )
}

/** Product and client filters */
function LibraryFilters() {
    const query = useLibraryStore((s) => s.query)
    const setQuery = useLibraryStore((s) => s.setQuery)
    const products = useProductsStore((s) => s.data)
    const clients = useClientOptionsStore((s) => s.data)

    const productOptions = [
        { value: '', label: 'All products' },
        ...(products ?? []).map((p) => ({ value: p.id, label: p.name })),
    ]
    const clientOptions = [
        { value: '', label: 'All clients' },
        ...(clients ?? []).map((c) => ({ value: c.id, label: c.name })),
    ]

    return (
        <div className="grid w-full gap-3 sm:grid-cols-2 lg:w-auto lg:min-w-[28rem]">
            <Select
                size="sm"
                aria-label="Filter by product"
                options={productOptions}
                value={productOptions.find((o) => o.value === (query.productId ?? '')) ?? productOptions[0]}
                onChange={(option) => setQuery({ productId: option?.value || null })}
                isSearchable={false}
            />
            <Select
                size="sm"
                aria-label="Filter by client"
                options={clientOptions}
                value={clientOptions.find((o) => o.value === (query.clientId ?? '')) ?? clientOptions[0]}
                onChange={(option) => setQuery({ clientId: option?.value || null })}
            />
        </div>
    )
}

/** The library: reusable scripts, reference architectures, demo assets, components and templates */
export default function LibraryClientPage() {
    usePageBreadcrumbs([{ label: 'Home', href: homePath }, { label: 'Library' }])
    const { can } = useSession()
    const canManage = can('knowledge.manage')
    const data = useLibraryStore((s) => s.data)
    const loading = useLibraryStore((s) => s.loading)
    const validating = useLibraryStore((s) => s.validating)
    const error = useLibraryStore((s) => s.error)
    const refresh = useLibraryStore((s) => s.refresh)
    const query = useLibraryStore((s) => s.query)
    const setQuery = useLibraryStore((s) => s.setQuery)
    const products = useProductsStore((s) => s.data)
    const searchParams = useSearchParams()
    const [creating, setCreating] = useState(false)
    // The folder being browsed and the view live in the address, so Back from an asset returns here
    const folder = searchParams.get('folder') ?? ''
    const view: LibraryView = searchParams.get('view') === 'list' ? 'list' : 'grid'

    const counts = useMemo(() => {
        const byKind = Object.fromEntries(ASSET_KINDS.map((kind) => [kind, 0])) as Record<AssetKind, number>
        for (const asset of data ?? []) byKind[asset.kind] += 1
        return byKind
    }, [data])
    const favoriteIds = useAssetFavoritesStore((s) => s.data)
    // The person's starred assets among these, last starred first
    const favorites = useMemo(() => {
        const order = new Map((favoriteIds ?? []).map((id, index) => [id, index]))
        return (data ?? []).filter((a) => order.has(a.id)).sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    }, [data, favoriteIds])
    const visible = useMemo(() => {
        if (query.favorites) return favorites
        return query.kind ? (data ?? []).filter((a) => a.kind === query.kind) : (data ?? [])
    }, [data, favorites, query.kind, query.favorites])
    const filtered = !!query.q || !!query.clientId || !!query.productId
    // Searches, filters and the Favorites tab look in every folder: one flat set of results, each saying where it's filed
    const flat = filtered || query.favorites
    // The shelves above the folders follow the open kind tab
    const shelfFavorites = query.kind ? favorites.filter((a) => a.kind === query.kind) : favorites
    const recent =
        visible.length > SHELF_SIZE
            ? [...visible].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, SHELF_SIZE)
            : []
    // Picking a kind tab (even the one already open) shows that kind from the top level, not the folder left open
    const toTopLevel = () => writeLibraryParams({ folder: '' })
    const kindLabel = query.kind ? assetKindPlural[query.kind].toLowerCase() : 'assets'

    const openFavorites = () => {
        setQuery({ favorites: true, kind: null })
        toTopLevel()
    }

    const empty = () => {
        if (query.favorites && !filtered) {
            return (
                <EmptyState
                    icon={<FavoriteIcon />}
                    title="No favorites yet"
                    description="Star an asset — rest on its tile and click the star — to keep it here. Your favorites follow you to every browser you sign in on."
                />
            )
        }
        if (filtered) {
            return (
                <EmptyState
                    icon={<SearchIcon />}
                    title={`No ${kindLabel} match`}
                    description="Try other words, or clear the product and client filters."
                    action={
                        <Button size="sm" onClick={() => setQuery({ q: '', clientId: null, productId: null })}>
                            Clear filters
                        </Button>
                    }
                />
            )
        }
        return (
            <EmptyState
                icon={query.kind ? navigationIcon[assetKindIcon[query.kind]] : navigationIcon.library}
                title={query.kind ? `No ${kindLabel} yet` : 'The library is empty'}
                description={
                    canManage
                        ? 'Add the scripts, reference architectures and demo assets your team reuses, so the next delivery starts from what already works.'
                        : 'Editors add reusable scripts, reference architectures and demo assets here. Check back soon, or search the knowledge base meanwhile.'
                }
                action={
                    canManage ? (
                        <Button size="sm" variant="solid" icon={<AddIcon />} onClick={() => setCreating(true)}>
                            {query.kind ? `New ${assetKindLabel[query.kind].toLowerCase()}` : 'New asset'}
                        </Button>
                    ) : undefined
                }
            />
        )
    }

    return (
        <>
            <PageHeader
                eyebrow="Library"
                title="Reusable assets"
                description="Sample scripts for Acterys, BPP and Fabric, reference architectures, demo assets, components and templates — ready to reuse on the next delivery."
                actions={
                    canManage && (
                        <Button variant="solid" size="sm" icon={<AddIcon />} onClick={() => setCreating(true)}>
                            New asset
                        </Button>
                    )
                }
            />

            <Card className="mb-6" bodyClass="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <LibrarySearch />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <LibraryFilters />
                    <ViewSwitch view={view} />
                </div>
            </Card>

            <Tabs
                value={query.favorites ? FAVORITES : (query.kind ?? ALL)}
                onChange={(value) =>
                    setQuery(
                        value === FAVORITES
                            ? { favorites: true, kind: null }
                            : { favorites: false, kind: value === ALL ? null : (value as AssetKind) },
                    )
                }
            >
                <Tabs.TabList className="mb-6">
                    <Tabs.TabNav value={ALL} icon={navigationIcon.library} onPick={toTopLevel}>
                        All
                        <KindCount count={data?.length} />
                    </Tabs.TabNav>
                    <Tabs.TabNav
                        value={FAVORITES}
                        icon={<FavoriteIcon />}
                        className="whitespace-nowrap"
                        onPick={toTopLevel}
                    >
                        Favorites
                        <KindCount count={data ? favorites.length : undefined} />
                    </Tabs.TabNav>
                    {ASSET_KINDS.map((kind) => (
                        <Tabs.TabNav
                            key={kind}
                            value={kind}
                            icon={navigationIcon[assetKindIcon[kind]]}
                            className="whitespace-nowrap"
                            onPick={toTopLevel}
                        >
                            {assetKindPlural[kind]}
                            <KindCount count={data ? counts[kind] : undefined} />
                        </Tabs.TabNav>
                    ))}
                </Tabs.TabList>
            </Tabs>

            {error && !data ? (
                <ErrorState message={error} onRetry={() => void refresh()} />
            ) : (
                <Loading loading={loading && !data} message="Loading the library…">
                    {flat ? (
                        visible.length === 0 ? (
                            <Card>{empty()}</Card>
                        ) : view === 'list' ? (
                            <ul
                                className={classNames(
                                    'divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-700 dark:bg-gray-800',
                                    validating && 'opacity-70 transition-opacity',
                                )}
                                aria-label="Results"
                                aria-busy={validating}
                            >
                                {visible.map((asset) => (
                                    <AssetRow key={asset.id} asset={asset} products={products} showFolder />
                                ))}
                            </ul>
                        ) : (
                            <ul
                                className={classNames(ASSET_TILE_GRID, validating && 'opacity-70 transition-opacity')}
                                aria-label="Results"
                                aria-busy={validating}
                            >
                                {visible.map((asset) => (
                                    <li key={asset.id}>
                                        <AssetFileTile asset={asset} products={products} showFolder />
                                    </li>
                                ))}
                            </ul>
                        )
                    ) : (
                        <div
                            className={classNames(validating && 'opacity-70 transition-opacity')}
                            aria-busy={validating}
                        >
                            {folder === '' && (
                                <>
                                    <AssetTileShelf
                                        label="Favorites"
                                        assets={shelfFavorites}
                                        products={products}
                                        limit={SHELF_SIZE}
                                        onSeeAll={openFavorites}
                                    />
                                    <AssetTileShelf
                                        label="Recently updated"
                                        assets={recent}
                                        products={products}
                                        limit={SHELF_SIZE}
                                    />
                                </>
                            )}
                            <AssetFolderView
                                assets={visible}
                                products={products}
                                canManage={canManage}
                                rootLabel="Library"
                                empty={<Card>{empty()}</Card>}
                                onMoved={() => void refresh()}
                                folder={folder}
                                onFolderChange={(next) => writeLibraryParams({ folder: next })}
                                view={view}
                            />
                        </div>
                    )}
                </Loading>
            )}

            {creating && (
                <NewAssetDialog
                    onClose={() => setCreating(false)}
                    defaultKind={query.kind}
                    folder={flat ? '' : folder}
                />
            )}
        </>
    )
}

function KindCount({ count }: { count: number | undefined }) {
    if (count === undefined) return null
    return (
        <span className="ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums dark:bg-gray-700 dark:text-gray-300">
            {count}
        </span>
    )
}

type LibraryView = 'grid' | 'list'

/** Puts the folder and view in the address (?folder=&view=list); grid and the top level are the defaults */
function writeLibraryParams(changes: { folder?: string; view?: LibraryView }) {
    const params = new URLSearchParams(window.location.search)
    for (const [key, value] of Object.entries(changes)) {
        if (value && !(key === 'view' && value === 'grid')) params.set(key, value)
        else params.delete(key)
    }
    const search = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}`)
}

/** Cards or one list */
function ViewSwitch({ view }: { view: LibraryView }) {
    return (
        <Segment
            size="sm"
            value={view}
            onChange={(value) => {
                if (value === 'grid' || value === 'list') writeLibraryParams({ view: value })
            }}
            aria-label="View"
            className="shrink-0"
        >
            <Segment.Item value="grid" type="button" aria-label="Grid view" title="Grid view">
                <GridViewIcon aria-hidden className="text-lg" />
            </Segment.Item>
            <Segment.Item value="list" type="button" aria-label="List view" title="List view">
                <ListViewIcon aria-hidden className="text-lg" />
            </Segment.Item>
        </Segment>
    )
}
