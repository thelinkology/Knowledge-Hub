'use client'

import { useId, useState } from 'react'
import Button from '@/components/ui/Button'
import AssetFileTile, { ASSET_TILE_GRID } from '@/components/library/AssetFileTile'
import TileSectionToggle from '@/components/library/browse/TileSectionToggle'
import type { AssetSummary } from '@/@types/library/Asset'
import type { Product } from '@/@types/products/Product'

interface AssetTileShelfProps {
    /** The line's text: "Favorites", "Recently updated" */
    label: string
    /** In the order shown; only the first `limit` appear */
    assets: AssetSummary[]
    products: Product[] | undefined
    limit: number
    /** Offered when there are more than `limit` (e.g. open the Favorites tab) */
    onSeeAll?: () => void
}

/**
 * A row of asset tiles above the library's folders (favorites, recently updated), drawn like the assets that
 * aren't in a folder: a line that opens and closes it, then the file icons. Hidden when it holds nothing.
 */
export default function AssetTileShelf({ label, assets, products, limit, onSeeAll }: AssetTileShelfProps) {
    const id = useId()
    const [open, setOpen] = useState(true)
    if (!assets.length) return null
    const more = assets.length > limit

    return (
        <section aria-labelledby={id} className="mb-5">
            <TileSectionToggle
                id={id}
                open={open}
                onToggle={() => setOpen(!open)}
                extra={
                    more &&
                    onSeeAll && (
                        <Button size="xs" variant="plain" onClick={onSeeAll}>
                            See all {assets.length}
                        </Button>
                    )
                }
            >
                {label}
                <span className="font-normal text-gray-500 tabular-nums dark:text-gray-400">
                    {Math.min(assets.length, limit)}
                    {more && ` of ${assets.length}`}
                </span>
            </TileSectionToggle>
            {open && (
                <ul className={`${ASSET_TILE_GRID} mt-2`} aria-label={label}>
                    {assets.slice(0, limit).map((asset) => (
                        <li key={asset.id}>
                            <AssetFileTile asset={asset} products={products} showFolder />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
