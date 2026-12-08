'use client'

import { useState } from 'react'
import EmptyState from '@/components/shared/EmptyState'
import Loading from '@/components/shared/Loading'
import ProductInstructions from '@/components/instructions/ProductInstructions'
import ProductSwitcher from '@/components/instructions/ProductSwitcher'
import navigationIcon from '@/configs/icons.config'
import { useProductsStore } from '@/stores/AppStores'

interface ClientInstructionsTabProps {
    client: { id: string; name: string; productIds: string[] }
}

/** The client page's "Instructions" tab: this client's additional agent instructions, per product */
export default function ClientInstructionsTab({ client }: ClientInstructionsTabProps) {
    const products = useProductsStore((s) => s.data)
    const [picked, setPicked] = useState<string | null>(null)

    if (!products) return <Loading loading message="Loading products…" />
    const clientProducts = products.filter((p) => client.productIds.includes(p.id))
    const product = clientProducts.find((p) => p.id === picked) ?? clientProducts[0]
    if (!product) {
        return (
            <EmptyState
                icon={navigationIcon.agent}
                title="No products for this client yet"
                description="Instructions are kept per product. Edit the client and add the products you deliver for them (for example Acterys)."
            />
        )
    }
    return (
        <>
            <ProductSwitcher products={clientProducts} value={product.id} onChange={setPicked} />
            <ProductInstructions
                key={product.id}
                productId={product.id}
                productName={product.name}
                client={{ id: client.id, name: client.name }}
            />
        </>
    )
}
