'use client'

import ProductLogo from '@/components/shared/ProductLogo'
import { fromNow } from '@/utils/dates'
import classNames from '@/utils/classNames'
import type { ArticleSummary } from '@/@types/knowledge/Article'
import type { Product } from '@/@types/products/Product'

/** Cards in the row (one row on a wide screen) */
export const RECENT_DOCUMENTS = 4

interface RecentDocumentsProps {
    /** Newest first; the first RECENT_DOCUMENTS show */
    articles: ArticleSummary[]
    products: Product[] | undefined
    /** The article in the quick view */
    selectedId: string | null
    onOpen: (article: ArticleSummary) => void
}

/**
 * "Recent documents": the latest changed articles as cards, each with a small picture of its first page (title and
 * summary) and its product's mark. Clicking one opens it in the quick view.
 */
export default function RecentDocuments({ articles, products, selectedId, onOpen }: RecentDocumentsProps) {
    const recent = articles.slice(0, RECENT_DOCUMENTS)
    if (!recent.length) return null
    return (
        <section aria-labelledby="recent-documents-heading">
            <h2 id="recent-documents-heading" className="mb-3 text-lg font-semibold">
                Recent documents
            </h2>
            <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                {recent.map((article) => {
                    const product = products?.find((p) => p.id === article.productId)
                    const selected = article.id === selectedId
                    return (
                        <li key={article.id}>
                            <button
                                type="button"
                                onClick={() => onOpen(article)}
                                aria-pressed={selected}
                                title={`Quick view: ${article.title}`}
                                className="group/doc block w-full rounded-2xl text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                                <span
                                    className={classNames(
                                        'relative block h-36 overflow-hidden rounded-2xl border bg-gray-50 transition duration-200 ease-out group-hover/doc:shadow-md dark:bg-gray-800/60',
                                        selected
                                            ? 'border-primary ring-1 ring-primary'
                                            : 'border-gray-200 group-hover/doc:border-gray-300 dark:border-gray-700',
                                    )}
                                >
                                    <PagePreview article={article} />
                                    {product && (
                                        <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-white p-0.5 shadow-sm dark:bg-gray-900">
                                            <ProductLogo product={{ ...product, logoUrl: '' }} size={22} />
                                        </span>
                                    )}
                                </span>
                                <span className="mt-2 line-clamp-1 block px-1 text-sm font-semibold text-gray-900 group-hover/doc:text-primary dark:text-gray-100">
                                    {article.title}
                                </span>
                                <span className="block text-xs text-gray-500 tabular-nums dark:text-gray-400">
                                    Updated {fromNow(article.updatedAt)}
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ul>
        </section>
    )
}

/** A tiny first page: a window with the title, the summary and a few lines, tilted up on hover */
function PagePreview({ article }: { article: ArticleSummary }) {
    return (
        <span
            aria-hidden
            className="absolute inset-x-6 top-4 bottom-0 block rounded-t-xl border border-b-0 border-gray-200 bg-white px-3 pt-2 text-left shadow-sm transition-transform duration-200 ease-out group-hover/doc:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover/doc:translate-y-0 dark:border-gray-700 dark:bg-gray-900"
        >
            <span className="mb-2 flex gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-error/70" />
                <span className="h-1.5 w-1.5 rounded-full bg-warning/70" />
                <span className="h-1.5 w-1.5 rounded-full bg-success/70" />
            </span>
            <span className="line-clamp-2 block text-[9px] leading-tight font-semibold text-gray-800 dark:text-gray-100">
                {article.title}
            </span>
            {article.summary ? (
                <span className="mt-1 line-clamp-3 block text-[7px] leading-snug text-gray-500 dark:text-gray-400">
                    {article.summary}
                </span>
            ) : null}
            <span className="mt-1.5 block space-y-1">
                <span className="block h-1 w-full rounded bg-gray-100 dark:bg-gray-800" />
                <span className="block h-1 w-5/6 rounded bg-gray-100 dark:bg-gray-800" />
                <span className="block h-1 w-2/3 rounded bg-gray-100 dark:bg-gray-800" />
            </span>
        </span>
    )
}
