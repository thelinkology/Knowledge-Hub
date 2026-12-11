import type { Metadata } from 'next'
import { ProductsSWRProvider } from '@/components/knowledge/reader/ArticleSWRProvider'
import { ClientOptionsSWRProvider, LibrarySWRProvider } from '@/components/library/LibrarySWRProviders'
import LibraryClientPage from '@/components/library/browse/LibraryClientPage'
import { getAssets } from '@/server/actions/library'
import { getProducts } from '@/server/actions/products'
import { requirePagePermission } from '@/server/actions/auth'
import { AssetsQuerySchema } from '@/@types/library/Asset'

export const metadata: Metadata = { title: 'Library' }

/** The library; the first load (unfiltered, as GET /api/assets gives it) comes with the page */
export default async function LibraryPage() {
    const user = await requirePagePermission('library.read')
    const [assets, products] = await Promise.all([getAssets(user, AssetsQuerySchema.parse({})), getProducts()])
    return (
        <ProductsSWRProvider products={products}>
            <ClientOptionsSWRProvider>
                <LibrarySWRProvider assets={assets}>
                    <LibraryClientPage />
                </LibrarySWRProvider>
            </ClientOptionsSWRProvider>
        </ProductsSWRProvider>
    )
}
