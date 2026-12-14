'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import Tooltip from '@/components/ui/Tooltip'
import AssetTypeIcon, { assetFileType } from '@/components/library/AssetTypeIcon'
import FavoriteButton from '@/components/library/FavoriteButton'
import { getAssetPath } from '@/configs/app.config'
import { formatDate, fromNow } from '@/utils/dates'
import { publishStatusLabel } from '@/@types/shared/PublishStatusOptions'
import classNames from '@/utils/classNames'
import type { AssetSummary } from '@/@types/library/Asset'
import type { Product } from '@/@types/products/Product'

/** The grid file tiles sit in: as many columns as fit, like icons in a file explorer */
export const ASSET_TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2'

/** How long the pointer rests on a tile before its details open */
const DETAILS_DELAY = 350

interface AssetFileTileProps {
    asset: AssetSummary
    products: Product[] | undefined
    /** Name the client in the details for a client's own asset (off on a client's own page) */
    showScope?: boolean
    /** Name the folder in the details (search and filter results, where folders aren't browsed) */
    showFolder?: boolean
    /** A control in the tile's corner (a "…" menu), outside the link; shown on hover and focus */
    action?: ReactNode
}

/**
 * A library asset in the grid, shown like a file in a file explorer: a large type icon (its snippet's language or
 * its kind) and the name. Resting the pointer on it, or focusing it, opens its details: summary, product, client,
 * folder, status and when it last changed. The star (top left) adds it to the person's favorites; it needs an
 * AssetFavoritesSWRProvider above.
 */
export default function AssetFileTile({
    asset,
    products,
    showScope = true,
    showFolder = false,
    action,
}: AssetFileTileProps) {
    const unpublished = asset.status !== 'published'
    return (
        <div className="group/tile group/fav relative h-full">
            <Tooltip
                title={<AssetDetails asset={asset} products={products} showScope={showScope} showFolder={showFolder} />}
                placement="bottom"
                openDelay={DETAILS_DELAY}
                wrapperClass="block h-full"
                className="max-w-72 text-left"
            >
                <Link
                    href={getAssetPath(asset.id)}
                    className="flex h-full flex-col items-center gap-2.5 rounded-2xl border border-transparent px-2 pt-5 pb-3 text-center transition-colors duration-200 ease-out hover:border-gray-200 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:hover:border-gray-700 dark:hover:bg-gray-800"
                >
                    <span className="relative transition-transform duration-200 ease-out group-hover/tile:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover/tile:translate-y-0">
                        <AssetTypeIcon asset={asset} size="lg" />
                        {unpublished && (
                            <span
                                className={classNames(
                                    'absolute -top-1 -right-1.5 h-3 w-3 rounded-full border-2 border-white dark:border-gray-900',
                                    asset.status === 'draft' ? 'bg-warning' : 'bg-gray-400',
                                )}
                            >
                                <span className="sr-only">({publishStatusLabel[asset.status]})</span>
                            </span>
                        )}
                    </span>
                    <span className="line-clamp-2 w-full text-sm leading-snug font-medium wrap-anywhere text-gray-800 group-hover/tile:text-primary dark:text-gray-100">
                        {asset.title}
                    </span>
                </Link>
            </Tooltip>
            <FavoriteButton asset={asset} className="absolute top-1 left-1" />
            {action && (
                <div className="absolute top-1 right-1 opacity-0 transition-opacity duration-150 group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100">
                    {action}
                </div>
            )}
        </div>
    )
}

/** The tile's hover card: what the asset is, where it belongs and when it changed */
function AssetDetails({
    asset,
    products,
    showScope,
    showFolder,
}: Required<Pick<AssetFileTileProps, 'asset' | 'products' | 'showScope' | 'showFolder'>>) {
    const product = products?.find((p) => p.id === asset.productId)
    const diagram = asset.diagramSummary
    const facts: [string, string | false | null][] = [
        ['Type', assetFileType(asset).label],
        ['Product', product?.name ?? 'Any product'],
        ['Client', showScope && (asset.clientName ?? 'Shared')],
        ['Folder', showFolder && (asset.folder || 'Not in a folder')],
        [
            'Diagram',
            diagram && `${diagram.views} ${diagram.views === 1 ? 'view' : 'views'} · ${diagram.components} components`,
        ],
        ['Status', asset.status !== 'published' && publishStatusLabel[asset.status]],
        ['Updated', `${fromNow(asset.updatedAt)} · ${formatDate(asset.updatedAt)}`],
    ]
    return (
        <span className="block space-y-1.5 py-1 text-xs">
            <span className="block text-sm leading-snug font-semibold wrap-anywhere text-white">{asset.title}</span>
            <span className="line-clamp-3 block text-gray-300">
                {asset.summary || <span className="italic">No summary yet.</span>}
            </span>
            <span className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 pt-1">
                {facts.map(
                    ([label, value]) =>
                        value && (
                            <span key={label} className="contents">
                                <span className="text-gray-400">{label}</span>
                                <span className="min-w-0 truncate text-gray-100 tabular-nums">{value}</span>
                            </span>
                        ),
                )}
            </span>
        </span>
    )
}
