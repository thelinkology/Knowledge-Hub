'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import Button from '@/components/ui/Button'
import Dropdown from '@/components/ui/Dropdown'
import Table from '@/components/ui/Table'
import FolderTile, { BrowserTile } from '@/components/shared/FolderTile'
import { ProductTag, PublishStatusTag } from '@/components/shared/KnowledgeTags'
import navigationIcon, {
    EditIcon,
    ExpandIcon,
    ExternalLinkIcon,
    FolderIcon,
    MoreIcon,
    ViewIcon,
} from '@/configs/icons.config'
import { getArticleEditPath, getArticlePath, getCollectionPath } from '@/configs/app.config'
import { useSWRCollection } from '@/services/knowledge'
import { buildTree, flattenTree } from '@/utils/articleTree'
import { fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import { articleKindIcon, articleKindLabel } from '@/@types/knowledge/ArticleKindOptions'
import type { BrowseSort, BrowseView } from './browseParams'
import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { KnowledgeCollection } from '@/@types/knowledge/KnowledgeCollection'
import type { Product } from '@/@types/products/Product'

const { THead, TBody, Tr, Th, Td } = Table

/** Top-level rows shown before "Show more" */
const PAGE = 25

type TopRow = { type: 'collection'; item: KnowledgeCollection } | { type: 'article'; item: ArticleSummary }

interface KnowledgeDocumentsProps {
    /** Shown as folders (none when the list is flat) */
    collections: KnowledgeCollection[]
    /** With folders: those in no collection are the loose rows; flat: every one */
    articles: ArticleSummary[]
    /** One flat list (an article type is picked: collections have no type) */
    flat: boolean
    products: Product[] | undefined
    view: BrowseView
    sort: BrowseSort
    /** Editors see each item's status */
    showStatus: boolean
    selectedId: string | null
    /** The quick view is docked beside the list: Product and Type move under the name, so nothing is cut off */
    compact?: boolean
    onQuickView: (article: ArticleSummary) => void
}

const byName = (a: TopRow, b: TopRow) => a.item.title.localeCompare(b.item.title)
const byUpdated = (a: TopRow, b: TopRow) => b.item.updatedAt.getTime() - a.item.updatedAt.getTime()

/**
 * "All documents": collections as folders that open in place to their article tree (sub-articles indented), then
 * the articles in no collection — as a table, or as tiles. Picking an article opens the quick view; its open
 * button goes to the full reader.
 */
export default function KnowledgeDocuments({
    collections,
    articles,
    flat,
    products,
    view,
    sort,
    showStatus,
    selectedId,
    compact = false,
    onQuickView,
}: KnowledgeDocumentsProps) {
    const router = useRouter()
    const [expanded, setExpanded] = useState<Set<string>>(new Set())
    const [shown, setShown] = useState(PAGE)
    const rows: TopRow[] = [
        ...(flat ? [] : collections.map((item) => ({ type: 'collection' as const, item }))),
        ...(flat ? articles : articles.filter((a) => !a.collectionId)).map((item) => ({
            type: 'article' as const,
            item,
        })),
    ].sort(sort === 'name' ? byName : byUpdated)
    const visible = rows.slice(0, shown)

    const toggle = (id: string) =>
        setExpanded((current) => {
            const next = new Set(current)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })

    const more = rows.length > shown && (
        <div className="flex justify-center border-t border-gray-200 py-3 dark:border-gray-700">
            <Button size="sm" onClick={() => setShown((n) => n + PAGE * 2)}>
                Show more ({rows.length - shown} more)
            </Button>
        </div>
    )

    if (view === 'grid') {
        return (
            <>
                <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3" aria-label="All documents">
                    {visible.map((row) => (
                        <li key={`${row.type}:${row.item.id}`}>
                            {row.type === 'collection' ? (
                                <FolderTile
                                    name={row.item.title}
                                    meta={articleCount(row.item.articleCount)}
                                    title={`Open the collection ${row.item.title}`}
                                    onOpen={() => router.push(getCollectionPath(row.item.id))}
                                    badge={
                                        showStatus &&
                                        row.item.status !== 'published' && <PublishStatusTag status={row.item.status} />
                                    }
                                />
                            ) : (
                                <BrowserTile
                                    icon={<KindIcon article={row.item} size="lg" />}
                                    name={row.item.title}
                                    title={`Quick view: ${row.item.title}`}
                                    meta={`${articleKindLabel[row.item.kind]} · Updated ${fromNow(row.item.updatedAt)}`}
                                    badge={
                                        showStatus &&
                                        row.item.status !== 'published' && <PublishStatusTag status={row.item.status} />
                                    }
                                    onOpen={() => onQuickView(row.item)}
                                />
                            )}
                        </li>
                    ))}
                </ul>
                {more}
            </>
        )
    }

    return (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
            <div className="overflow-x-auto">
                <Table hoverable className={compact ? 'w-full' : 'min-w-[40rem]'}>
                    <THead>
                        <Tr>
                            <Th className="w-full">Name</Th>
                            {!compact && <Th>Product</Th>}
                            {!compact && <Th>Type</Th>}
                            <Th>Updated</Th>
                            {showStatus && <Th>Status</Th>}
                            <Th>
                                <span className="sr-only">Actions</span>
                            </Th>
                        </Tr>
                    </THead>
                    <TBody>
                        {visible.map((row) =>
                            row.type === 'collection' ? (
                                <CollectionRows
                                    key={`collection:${row.item.id}`}
                                    collection={row.item}
                                    open={expanded.has(row.item.id)}
                                    onToggle={() => toggle(row.item.id)}
                                    products={products}
                                    showStatus={showStatus}
                                    selectedId={selectedId}
                                    compact={compact}
                                    onQuickView={onQuickView}
                                />
                            ) : (
                                <ArticleRow
                                    key={`article:${row.item.id}`}
                                    article={row.item}
                                    depth={0}
                                    products={products}
                                    showStatus={showStatus}
                                    selected={row.item.id === selectedId}
                                    compact={compact}
                                    onQuickView={onQuickView}
                                />
                            ),
                        )}
                    </TBody>
                </Table>
            </div>
            {more}
        </div>
    )
}

const articleCount = (count: number) => `${count} ${count === 1 ? 'article' : 'articles'}`

/** The article's type, as a small coloured square */
function KindIcon({ article, size = 'sm' }: { article: ArticleSummary; size?: 'sm' | 'lg' }) {
    return (
        <span
            aria-hidden
            className={classNames(
                'flex shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary',
                size === 'lg' ? 'h-10 w-10 text-xl' : 'h-7 w-7 text-base',
            )}
        >
            {navigationIcon[articleKindIcon[article.kind]]}
        </span>
    )
}

/** Indents a tree row: a guide line per level, like a file explorer */
function Indent({ depth, children }: { depth: number; children: ReactNode }) {
    return (
        <span className="flex min-w-0 items-center" style={{ paddingLeft: `${depth * 1.5}rem` }}>
            {depth > 0 && (
                <span aria-hidden className="mr-2 -ml-3 self-stretch border-l border-gray-200 dark:border-gray-600" />
            )}
            {children}
        </span>
    )
}

interface CollectionRowsProps {
    collection: KnowledgeCollection
    open: boolean
    onToggle: () => void
    products: Product[] | undefined
    showStatus: boolean
    selectedId: string | null
    compact: boolean
    onQuickView: (article: ArticleSummary) => void
}

/** A collection's row; opened, its articles load and follow as a tree */
function CollectionRows({
    collection,
    open,
    onToggle,
    products,
    showStatus,
    selectedId,
    compact,
    onQuickView,
}: CollectionRowsProps) {
    const detail = useSWRCollection(open ? collection.id : null)
    const tree = detail.data ? flattenTree(buildTree(detail.data.articles)) : []
    const colSpan = (compact ? 3 : 5) + Number(showStatus)

    return (
        <>
            <Tr className="cursor-pointer" onClick={onToggle}>
                <Td className="max-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation()
                                onToggle()
                            }}
                            aria-expanded={open}
                            title={collection.title}
                            aria-label={`${open ? 'Close' : 'Open'} ${collection.title}`}
                            className="flex min-w-0 items-center gap-2 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-primary"
                        >
                            <ExpandIcon
                                aria-hidden
                                className={classNames(
                                    'shrink-0 text-gray-400 transition-transform motion-reduce:transition-none',
                                    !open && '-rotate-90',
                                )}
                            />
                            <FolderIcon aria-hidden className="shrink-0 text-2xl text-folder" />
                            <span className="truncate font-semibold text-gray-900 dark:text-gray-100">
                                {collection.title}
                            </span>
                        </button>
                        <span className="shrink-0 text-xs text-gray-500 tabular-nums dark:text-gray-400">
                            {articleCount(collection.articleCount)}
                        </span>
                    </span>
                </Td>
                {!compact && (
                    <Td className="whitespace-nowrap">
                        <ProductTag productId={collection.productId} products={products} />
                    </Td>
                )}
                {!compact && <Td className="text-sm text-gray-500 dark:text-gray-400">Collection</Td>}
                <Td className="text-sm whitespace-nowrap text-gray-500 tabular-nums dark:text-gray-400">
                    {fromNow(collection.updatedAt)}
                </Td>
                {showStatus && (
                    <Td className="whitespace-nowrap">
                        <PublishStatusTag status={collection.status} />
                    </Td>
                )}
                <Td className="text-right">
                    <RowMenu
                        label={collection.title}
                        items={[
                            {
                                label: 'Open the collection',
                                icon: <ExternalLinkIcon />,
                                href: getCollectionPath(collection.id),
                            },
                        ]}
                    />
                </Td>
            </Tr>
            {open &&
                (detail.error && !detail.data ? (
                    <Tr>
                        <Td colSpan={colSpan} className="text-sm text-error">
                            Couldn’t load this collection’s articles.{' '}
                            <button type="button" className="underline" onClick={() => void detail.mutate()}>
                                Try again
                            </button>
                        </Td>
                    </Tr>
                ) : !detail.data ? (
                    <Tr>
                        <Td colSpan={colSpan} className="text-sm text-gray-500">
                            <span className="pl-12">Loading the articles…</span>
                        </Td>
                    </Tr>
                ) : tree.length === 0 ? (
                    <Tr>
                        <Td colSpan={colSpan} className="text-sm text-gray-500">
                            <span className="pl-12">No articles here yet.</span>
                        </Td>
                    </Tr>
                ) : (
                    tree.map((entry) => (
                        <ArticleRow
                            key={entry.item.id}
                            article={entry.item}
                            depth={entry.depth + 1}
                            products={products}
                            showStatus={showStatus}
                            selected={entry.item.id === selectedId}
                            compact={compact}
                            onQuickView={onQuickView}
                        />
                    ))
                ))}
        </>
    )
}

interface ArticleRowProps {
    article: ArticleSummary
    /** 0 = top level; 1 = in a collection; more = a sub-article */
    depth: number
    products: Product[] | undefined
    showStatus: boolean
    selected: boolean
    compact: boolean
    onQuickView: (article: ArticleSummary) => void
}

/** An article's row: clicking anywhere on it (or the eye) opens the quick view; "…" opens the reader or the editor */
function ArticleRow({ article, depth, products, showStatus, selected, compact, onQuickView }: ArticleRowProps) {
    const canEdit = showStatus
    const product = compact && products?.find((p) => p.id === article.productId)
    return (
        <Tr
            className={classNames('cursor-pointer', selected && 'bg-primary-subtle/60 dark:bg-primary/10')}
            onClick={() => onQuickView(article)}
        >
            <Td className="max-w-0">
                <Indent depth={depth}>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation()
                            onQuickView(article)
                        }}
                        aria-pressed={selected}
                        title={`Quick view: ${article.title}`}
                        className="flex min-w-0 items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-primary"
                    >
                        <KindIcon article={article} />
                        <span className="min-w-0">
                            <span
                                className={classNames(
                                    'block truncate font-medium',
                                    selected ? 'text-primary' : 'text-gray-900 dark:text-gray-100',
                                )}
                            >
                                {article.title}
                            </span>
                            {compact && (
                                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                    {articleKindLabel[article.kind]}
                                    {product && ` · ${product.name}`}
                                </span>
                            )}
                        </span>
                    </button>
                </Indent>
            </Td>
            {!compact && (
                <Td className="whitespace-nowrap">
                    <ProductTag productId={article.productId} products={products} />
                </Td>
            )}
            {!compact && (
                <Td className="text-sm whitespace-nowrap text-gray-500 dark:text-gray-400">
                    {articleKindLabel[article.kind]}
                </Td>
            )}
            <Td className="text-sm whitespace-nowrap text-gray-500 tabular-nums dark:text-gray-400">
                {fromNow(article.updatedAt)}
            </Td>
            {showStatus && (
                <Td className="whitespace-nowrap">
                    <PublishStatusTag status={article.status} />
                </Td>
            )}
            <Td className="text-right whitespace-nowrap">
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation()
                        onQuickView(article)
                    }}
                    title="Quick view"
                    aria-label={`Quick view: ${article.title}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary dark:hover:bg-gray-700"
                >
                    <ViewIcon aria-hidden />
                </button>
                <RowMenu
                    label={article.title}
                    items={[
                        { label: 'Open the article', icon: <ExternalLinkIcon />, href: getArticlePath(article.id) },
                        ...(canEdit
                            ? [{ label: 'Edit', icon: <EditIcon />, href: getArticleEditPath(article.id) }]
                            : []),
                    ]}
                />
            </Td>
        </Tr>
    )
}

interface RowMenuItem {
    label: string
    icon: ReactNode
    href: string
}

/** A row's "…" menu (kept out of the row's click, which opens the quick view) */
function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
    const router = useRouter()
    return (
        <span className="inline-block" onClick={(e) => e.stopPropagation()}>
            <Dropdown
                placement="bottom-end"
                renderTitle={
                    <Button
                        size="xs"
                        variant="plain"
                        icon={<MoreIcon />}
                        aria-label={`Actions for ${label}`}
                        title="Actions"
                    />
                }
            >
                {items.map((item) => (
                    <Dropdown.Item key={item.href} eventKey={item.href} onClick={() => router.push(item.href)}>
                        <span className="flex items-center gap-2">
                            <span aria-hidden className="text-lg">
                                {item.icon}
                            </span>
                            {item.label}
                        </span>
                    </Dropdown.Item>
                ))}
            </Dropdown>
        </span>
    )
}
