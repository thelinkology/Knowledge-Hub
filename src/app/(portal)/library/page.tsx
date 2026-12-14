import type { Metadata } from 'next'
import { ProductsSWRProvider } from '@/components/knowledge/reader/ArticleSWRProvider'
import {
    AssetFavoritesSWRProvider,
    ClientOptionsSWRProvider,
    LibrarySWRProvider,
} from '@/components/library/LibrarySWRProviders'
import LibraryClientPage from '@/components/library/browse/LibraryClientPage'
import { getAssets } from '@/server/actions/library'
import { getFavoriteAssetIds } from '@/server/actions/library/favorites'
import { getProducts } from '@/server/actions/products'
import { requirePagePermission } from '@/server/actions/auth'
import { AssetsQuerySchema } from '@/@types/library/Asset'

export const metadata: Metadata = { title: 'Library' }

/** The library; the first load (unfiltered, as GET /api/assets gives it) and the person's favorites come with the page */
export default async function LibraryPage() {
    const user = await requirePagePermission('library.read')
    const [assets, products, favorites] = await Promise.all([
        getAssets(user, AssetsQuerySchema.parse({})),
        getProducts(),
        getFavoriteAssetIds(user),
    ])
    return (
        <ProductsSWRProvider products={products}>
            <ClientOptionsSWRProvider>
                <LibrarySWRProvider assets={assets}>
                    <AssetFavoritesSWRProvider favorites={favorites}>
                        <LibraryClientPage />
                    </AssetFavoritesSWRProvider>
                </LibrarySWRProvider>
            </ClientOptionsSWRProvider>
        </ProductsSWRProvider>
    )
}
