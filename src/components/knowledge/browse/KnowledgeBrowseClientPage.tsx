'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Button from '@/components/ui/Button'
import Card from '@/components/ui/Card'
import Drawer from '@/components/ui/Drawer'
import Dropdown from '@/components/ui/Dropdown'
import Segment from '@/components/ui/Segment'
import EmptyState from '@/components/shared/EmptyState'
import ErrorState from '@/components/shared/ErrorState'
import Loading from '@/components/shared/Loading'
import ArticleQuickView from './ArticleQuickView'
import BrowseFilters from './BrowseFilters'
import CollectionDialog from './CollectionDialog'
import KnowledgeDocuments from './KnowledgeDocuments'
import RecentDocuments from './RecentDocuments'
import KnowledgeSearchBox from './KnowledgeSearchBox'
import KnowledgeHeroBackdrop from './KnowledgeHeroBackdrop'
import NewArticleDialog from './NewArticleDialog'
import SearchResults from './SearchResults'
import {
    SHARED_CLIENT,
    getBrowseHref,
    hasNarrowingFilters,
    readBrowseFilters,
    type BrowseFilters as Filters,
    type BrowseSort,
} from './browseParams'
import navigationIcon, { AddIcon, CheckIcon, GridViewIcon, ListViewIcon, SortIcon } from '@/configs/icons.config'
import { getCollectionPath, knowledgePath } from '@/configs/app.config'
import { useSWRArticles, useSWRCollections } from '@/services/knowledge'
import { useSWRClients } from '@/services/clients'
import { useProductsStore } from '@/stores/AppStores'
import useSession from '@/utils/hooks/useSession'
import { usePageBreadcrumbs } from '@/utils/hooks/useBreadcrumbs'
import { tryGetErrorMessage } from '@/utils/errors'
import useMediaQuery from '@/utils/hooks/useMediaQuery'
import classNames from '@/utils/classNames'
import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { ClientSummary } from '@/@types/clients/Client'
import type { Product } from '@/@types/products/Product'

/**
 * The knowledge browser: a hero search, then either ranked search results (with ?q=, filters above them) or the
 * documents: recent ones as cards, and all of them as a tree table or tiles with filters, sort and a quick view.
 */
export default function KnowledgeBrowseClientPage() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const filters = useMemo(() => readBrowseFilters(searchParams), [searchParams])
    const { can } = useSession()
    const canManage = can('knowledge.manage')
    const products = useProductsStore((s) => s.data)
    const clients = useSWRClients()
    const [newArticleOpen, setNewArticleOpen] = useState(false)
    const [newCollectionOpen, setNewCollectionOpen] = useState(false)

    usePageBreadcrumbs(
        filters.q
            ? [{ label: 'Knowledge', href: knowledgePath }, { label: `Search: ${filters.q}` }]
            : [{ label: 'Knowledge' }],
    )

    const updateFilters = useCallback(
        (patch: Partial<Filters>) => router.replace(getBrowseHref({ ...filters, ...patch }), { scroll: false }),
        [router, filters],
    )
    const search = (q: string) => router.push(getBrowseHref({ ...filters, q }))

    return (
        <>
            <section className="relative isolate mb-6 overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-br from-teal-50 via-cyan-50 to-emerald-50 px-4 py-8 sm:px-8 md:py-10 dark:border-gray-700 dark:from-teal-500/10 dark:via-gray-900 dark:to-cyan-500/10">
                <KnowledgeHeroBackdrop />
                <div className="animate-rise-in flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="max-w-2xl">
                        <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                            Knowledge
                        </div>
                        <h1 className="text-2xl md:text-4xl">Find what the team already knows</h1>
                        <p className="mt-2 text-gray-600 dark:text-gray-300">
                            Articles, how-to guides and best practices, plus scripts and reference architectures from
                            the library.
                        </p>
                    </div>
                    {canManage && (
                        <div className="flex shrink-0 flex-wrap gap-2">
                            <Button size="sm" icon={<AddIcon />} onClick={() => setNewCollectionOpen(true)}>
                                New collection
                            </Button>
                            <Button
                                size="sm"
                                variant="solid"
                                icon={<AddIcon />}
                                onClick={() => setNewArticleOpen(true)}
                            >
                                New article
                            </Button>
                        </div>
                    )}
                </div>
                <KnowledgeSearchBox
                    key={filters.q}
                    defaultValue={filters.q}
                    onSearch={search}
                    className="mt-6 max-w-3xl"
                />
            </section>

            {filters.q ? (
                <>
                    <Card className="mb-6">
                        <BrowseFilters
                            filters={filters}
                            products={products}
                            clients={clients.data}
                            clientsLoading={clients.isLoading}
                            onChange={updateFilters}
                        />
                    </Card>
                    <SearchResults
                        filters={filters}
                        products={products}
                        clients={clients.data}
                        onChange={updateFilters}
                    />
                </>
            ) : (
                <BrowseSections
                    filters={filters}
                    products={products}
                    clients={clients.data}
                    clientsLoading={clients.isLoading}
                    canManage={canManage}
                    onChange={updateFilters}
                    onNewArticle={() => setNewArticleOpen(true)}
                    onNewCollection={() => setNewCollectionOpen(true)}
                />
            )}

            {newArticleOpen && <NewArticleDialog onClose={() => setNewArticleOpen(false)} />}
            {newCollectionOpen && (
                <CollectionDialog
                    onClose={() => setNewCollectionOpen(false)}
                    onSaved={(collection) => router.push(getCollectionPath(collection.id))}
                />
            )}
        </>
    )
}

interface BrowseSectionsProps {
    filters: Filters
    products: Product[] | undefined
    clients: ClientSummary[] | undefined
    clientsLoading: boolean
    canManage: boolean
    onChange: (patch: Partial<Filters>) => void
    onNewArticle: () => void
    onNewCollection: () => void
}

/**
 * Without a query: "Recent documents" (cards), then "All documents" — collections as folders with their article
 * trees, and the articles in no collection — as a table or tiles. An article opens in the quick view beside the
 * list (a drawer on smaller screens).
 */
function BrowseSections({
    filters,
    products,
    clients,
    clientsLoading,
    canManage,
    onChange,
    onNewArticle,
    onNewCollection,
}: BrowseSectionsProps) {
    const filtered = hasNarrowingFilters(filters)
    const clientId = filters.client && filters.client !== SHARED_CLIENT ? filters.client : undefined
    // Collections have no article type, so they're hidden (and not loaded) while one is picked
    const collections = useSWRCollections(filters.kind ? null : { clientId, productId: filters.product || undefined })
    const articles = useSWRArticles({
        clientId,
        productId: filters.product || undefined,
        kind: filters.kind || undefined,
        scope: filters.client === SHARED_CLIENT ? 'shared' : undefined,
    })
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const docked = useMediaQuery('(min-width: 1280px)')
    const closeQuickView = useCallback(() => setSelectedId(null), [])
    useEffect(() => {
        if (!selectedId) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeQuickView()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [selectedId, closeQuickView])

    const collectionList = useMemo(
        () => (collections.data ?? []).filter((c) => filters.client !== SHARED_CLIENT || !c.clientId),
        [collections.data, filters.client],
    )
    const articleList = useMemo(() => articles.data ?? [], [articles.data])
    const recent = useMemo(
        () => [...articleList].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
        [articleList],
    )
    const flat = !!filters.kind
    const loading = articles.isLoading || (!flat && collections.isLoading)
    const error = (articles.error && !articles.data) || (!flat && collections.error && !collections.data)
    const empty = !articleList.length && (flat || !collectionList.length)
    const quickView = (article: ArticleSummary) =>
        setSelectedId((current) => (current === article.id ? null : article.id))

    const documents = (
        <div className="min-w-0 space-y-8">
            {!filtered && (
                <RecentDocuments articles={recent} products={products} selectedId={selectedId} onOpen={quickView} />
            )}

            <section aria-labelledby="all-documents-heading">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <h2 id="all-documents-heading" className="text-lg font-semibold">
                        {filtered ? 'Documents' : 'All documents'}
                    </h2>
                    <div className="flex items-center gap-2">
                        <SortMenu sort={filters.sort} onChange={(sort) => onChange({ sort })} />
                        <Segment
                            size="sm"
                            value={filters.view}
                            onChange={(value) => (value === 'grid' || value === 'list') && onChange({ view: value })}
                            aria-label="View"
                        >
                            <Segment.Item value="list" type="button" aria-label="List view" title="List view">
                                <ListViewIcon aria-hidden className="text-lg" />
                            </Segment.Item>
                            <Segment.Item value="grid" type="button" aria-label="Grid view" title="Grid view">
                                <GridViewIcon aria-hidden className="text-lg" />
                            </Segment.Item>
                        </Segment>
                    </div>
                </div>
                <div className="mb-4">
                    <BrowseFilters
                        filters={filters}
                        products={products}
                        clients={clients}
                        clientsLoading={clientsLoading}
                        onChange={onChange}
                    />
                </div>
                {error ? (
                    <Card>
                        <ErrorState
                            message={tryGetErrorMessage(articles.error ?? collections.error)}
                            onRetry={() => {
                                void articles.mutate()
                                void collections.mutate()
                            }}
                        />
                    </Card>
                ) : (
                    <Loading loading={loading && empty} message="Loading documents…">
                        {empty ? (
                            <Card>
                                <EmptyState
                                    compact
                                    icon={navigationIcon.article}
                                    title={filtered ? 'Nothing matches these filters' : 'No documents yet'}
                                    description={
                                        filtered
                                            ? 'Try another product, client or type, or clear the filters.'
                                            : canManage
                                              ? 'Write the first article, or group related ones into a collection people read in order.'
                                              : 'Nothing has been published here yet. Use the search above, or check back soon.'
                                    }
                                    action={
                                        filtered ? (
                                            <Button
                                                size="sm"
                                                onClick={() => onChange({ product: '', client: '', kind: '' })}
                                            >
                                                Clear filters
                                            </Button>
                                        ) : canManage ? (
                                            <div className="flex gap-2">
                                                <Button size="sm" icon={<AddIcon />} onClick={onNewCollection}>
                                                    New collection
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="solid"
                                                    icon={<AddIcon />}
                                                    onClick={onNewArticle}
                                                >
                                                    New article
                                                </Button>
                                            </div>
                                        ) : undefined
                                    }
                                />
                            </Card>
                        ) : (
                            <div className={classNames(articles.isValidating && 'opacity-80 transition-opacity')}>
                                <KnowledgeDocuments
                                    collections={collectionList}
                                    articles={articleList}
                                    flat={flat}
                                    products={products}
                                    view={filters.view}
                                    sort={filters.sort}
                                    showStatus={canManage}
                                    selectedId={selectedId}
                                    compact={!!selectedId && docked}
                                    onQuickView={quickView}
                                />
                            </div>
                        )}
                    </Loading>
                )}
            </section>
        </div>
    )

    return (
        <>
            <div
                className={classNames(
                    selectedId && docked && 'grid grid-cols-[minmax(0,1fr)_minmax(22rem,30rem)] items-start gap-6',
                )}
            >
                {documents}
                {selectedId && docked && (
                    <aside
                        aria-label="Quick view"
                        className="sticky top-4 h-[calc(100vh-2rem)] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-800"
                    >
                        <ArticleQuickView
                            key={selectedId}
                            articleId={selectedId}
                            products={products}
                            onClose={closeQuickView}
                        />
                    </aside>
                )}
            </div>
            <Drawer
                isOpen={!!selectedId && !docked}
                onClose={closeQuickView}
                onRequestClose={closeQuickView}
                placement="right"
                width="min(32rem, 100vw)"
                closable={false}
                bodyClass="p-0"
            >
                {selectedId && !docked && (
                    <ArticleQuickView
                        key={selectedId}
                        articleId={selectedId}
                        products={products}
                        onClose={closeQuickView}
                    />
                )}
            </Drawer>
        </>
    )
}

const SORTS: { value: BrowseSort; label: string }[] = [
    { value: 'updated', label: 'Last updated' },
    { value: 'name', label: 'Name (A–Z)' },
]

/** "Sort": last updated first, or by name */
function SortMenu({ sort, onChange }: { sort: BrowseSort; onChange: (sort: BrowseSort) => void }) {
    return (
        <Dropdown
            placement="bottom-end"
            renderTitle={
                <Button
                    size="sm"
                    icon={<SortIcon />}
                    aria-label={`Sort: ${SORTS.find((s) => s.value === sort)?.label}`}
                >
                    Sort
                </Button>
            }
        >
            {SORTS.map((option) => (
                <Dropdown.Item
                    key={option.value}
                    eventKey={option.value}
                    active={option.value === sort}
                    onClick={() => onChange(option.value)}
                >
                    <span className="flex items-center gap-2">
                        <span aria-hidden className="w-4 text-primary">
                            {option.value === sort && <CheckIcon />}
                        </span>
                        {option.label}
                    </span>
                </Dropdown.Item>
            ))}
        </Dropdown>
    )
}
