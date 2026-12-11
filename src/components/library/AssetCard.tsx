import Link from 'next/link'
import type { ReactNode } from 'react'
import { ProductTag, PublishStatusTag } from '@/components/shared/KnowledgeTags'
import navigationIcon, { FolderIcon } from '@/configs/icons.config'
import { getAssetPath } from '@/configs/app.config'
import { assetKindIcon, assetKindLabel, type AssetSummary } from '@/@types/library/Asset'
import { formatDate } from '@/utils/dates'
import classNames from '@/utils/classNames'
import type { Product } from '@/@types/products/Product'

interface AssetCardProps {
    asset: AssetSummary
    products: Product[] | undefined
    /** Show the client's name for a client's own asset (off on a client's own page) */
    showScope?: boolean
    /** Show the asset's folder (search and filter results, where folders aren't browsed) */
    showFolder?: boolean
    /** A control in the card's corner (e.g. a "…" menu), outside the card's link */
    action?: ReactNode
    className?: string
}

/**
 * A library asset in a grid, kept calm: its kind's icon, the title, two lines of summary and one quiet line of
 * facts (product, kind, client, updated). The rest (components, code, links) is on the asset's page.
 */
export default function AssetCard({
    asset,
    products,
    showScope = true,
    showFolder = false,
    action,
    className,
}: AssetCardProps) {
    const facts = [
        assetKindLabel[asset.kind],
        showScope && asset.clientName ? asset.clientName : null,
        showFolder && asset.folder ? asset.folder : null,
    ].filter(Boolean)

    return (
        <div className="group/card relative h-full">
            <Link
                href={getAssetPath(asset.id)}
                className={classNames(
                    'flex h-full flex-col rounded-2xl border border-gray-200 bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:hover:translate-y-0 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-600',
                    className,
                )}
            >
                <div className="flex items-center gap-2 pr-8">
                    <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-subtle text-lg text-primary"
                        aria-hidden
                    >
                        {navigationIcon[assetKindIcon[asset.kind]]}
                    </span>
                    {asset.status !== 'published' && <PublishStatusTag status={asset.status} className="ml-auto" />}
                </div>
                <h3 className="mt-3 line-clamp-2 text-base leading-snug font-semibold text-gray-900 group-hover/card:text-primary dark:text-gray-100">
                    {asset.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-sm text-gray-500 dark:text-gray-400">
                    {asset.summary || <span className="italic">No summary yet.</span>}
                </p>
                <div className="mt-auto flex items-center gap-2 pt-4 text-xs text-gray-500 dark:text-gray-400">
                    <ProductTag productId={asset.productId} products={products} />
                    <span className="flex min-w-0 items-center gap-1 truncate">
                        {showFolder && asset.folder && <FolderIcon aria-hidden className="shrink-0 text-folder" />}
                        <span className="truncate">{facts.join(' · ')}</span>
                    </span>
                    <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums">
                        {formatDate(asset.updatedAt)}
                    </span>
                </div>
            </Link>
            {action && <div className="absolute top-4 right-4">{action}</div>}
        </div>
    )
}
